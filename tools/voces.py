"""Records the ship's radio lines once, as voz/<id>.m4a, with Gemini's prebuilt voices.

The game only plays the recordings: no key and no network call ships with it.
Usage (macOS, needs afconvert): GEMINI_API_KEY=... python3 tools/voces.py [id ...]   (no ids: record the missing ones)
Needs the google-genai package. Recording all of them costs a few cents.
"""
import array, asyncio, os, re, subprocess, sys, unicodedata, wave
from pathlib import Path
from google import genai
from google.genai import types

MODEL = os.environ.get("LIVE_MODEL", "gemini-3.8-live")
OUT = Path(__file__).resolve().parent.parent / "voz"
ACTOR = ("Eres un actor de doblaje español, de España, sin acento extranjero. Interpretas a {who} de un portaaviones que habla por radio "
         "con un piloto: {tone}. Te dan una frase entre comillas angulares. Di exactamente esa frase, palabra por palabra y una sola vez, "
         "sin añadir, quitar ni comentar nada.")
CAST = {
    "lso": ("Charon", "el oficial de señales de apontaje", "voz clara, rápida y firme; cuando hay signos de exclamación, con urgencia"),
    "cat": ("Kore", "la oficial de catapulta", "voz enérgica, breve y segura, por encima del ruido de los motores"),
    "boss": ("Orus", "el jefe de vuelo, en la torre", "voz grave, tranquila y con autoridad"),
    "ctl": ("Leda", "la controladora de aproximación", "voz serena, precisa y profesional"),
}
LINES = {
    "lso-balon": ("lso", "Bola. Recibido."), "lso-motor": ("lso", "¡Motor!"), "lso-alto": ("lso", "Vas alto."), "lso-izquierda": ("lso", "Ven a la izquierda."),
    "lso-derecha": ("lso", "Ven a la derecha."), "lso-lento": ("lso", "Vas lento."), "lso-rapido": ("lso", "Vas rápido."), "lso-gancho": ("lso", "¡Gancho! ¡Gancho!"),
    "lso-fuera": ("lso", "¡Al aire! ¡Al aire!"), "lso-bolter": ("lso", "¡Bolter, bolter! Motor a fondo."),
    "cat-ready": ("cat", "Tres cero uno, en tensión. Motor al tope y saluda."), "cat-salute": ("cat", "Saludo recibido."), "cat-parked": ("cat", "En la catapulta. Te rearmamos."),
    "boss-air": ("boss", "Tres cero uno, en el aire."), "boss-hunt": ("boss", "Tres cero uno, en el aire. Buena caza."),
    "boss-trap1": ("boss", "Tres cero uno a bordo, cable uno."), "boss-trap2": ("boss", "Tres cero uno a bordo. Cable dos."),
    "boss-trap3": ("boss", "Tres cero uno a bordo. Cable tres."), "boss-trap4": ("boss", "Tres cero uno a bordo. Cable cuatro."),
    "boss-raid": ("boss", "Bombarderos rumbo al barco."), "boss-sunk": ("boss", "Blanco hundido. Buen trabajo. Vuelve a cubierta."),
    "ctl-ball": ("ctl", "Tres cero uno, a una milla. Canta la bola."), "ctl-fuel": ("ctl", "Tres cero uno, combustible justo. Vuelve a casa."),
}

def plain(s):
    s = unicodedata.normalize("NFD", s.lower()); s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = re.sub(r"\b301\b", "tres cero uno", s)
    for d, w in (("1", "uno"), ("2", "dos"), ("3", "tres"), ("4", "cuatro")): s = re.sub(r"\b%s\b" % d, w, s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()

def trim(pcm, rate=24000, floor=500, pad=0.07):
    a = array.array("h"); a.frombytes(bytes(pcm[: len(pcm) // 2 * 2]))
    loud = [i for i, v in enumerate(a) if abs(v) > floor]
    if not loud: return a
    return a[max(0, loud[0] - int(pad * rate)): min(len(a), loud[-1] + int(pad * 2 * rate))]

async def one(client, lid):
    who, text = LINES[lid]; voice, role, tone = CAST[who]
    cfg = types.LiveConnectConfig(
        response_modalities=["AUDIO"], system_instruction=ACTOR.format(who=role, tone=tone), output_audio_transcription=types.AudioTranscriptionConfig(),
        speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice))))
    for attempt in range(8):
        pcm, heard = bytearray(), ""
        async with client.aio.live.connect(model=MODEL, config=cfg) as live:
            await live.send_realtime_input(text="«%s»" % text)
            async for msg in live.receive():
                sc = msg.server_content
                if sc and sc.output_transcription and sc.output_transcription.text: heard += sc.output_transcription.text
                if sc and sc.model_turn:
                    for part in sc.model_turn.parts:
                        if part.inline_data: pcm += part.inline_data.data
                if sc and sc.turn_complete: break
        secs = len(trim(pcm)) / 24000
        if plain(heard) == plain(text) and 0.3 < secs < 1.0 + 0.095 * len(text): break      # the right words, at a radio's pace
        print("  again:", lid, repr(heard.strip()), "%.1fs" % secs)
    else:
        print("FAILED", lid); return False
    a = trim(pcm); wav = OUT / (lid + ".wav")
    with wave.open(str(wav), "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(a.tobytes())
    subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "56000", str(wav), str(OUT / (lid + ".m4a"))], check=True); wav.unlink()
    print(lid, "%.1fs" % (len(a) / 24000), voice); return True

async def main():
    key = os.environ.get("GEMINI_API_KEY")
    if not key: sys.exit("set GEMINI_API_KEY")
    OUT.mkdir(exist_ok=True); client = genai.Client(api_key=key, http_options={"api_version": "v1beta"})
    ids = sys.argv[1:] or [k for k in LINES if not (OUT / (k + ".m4a")).exists()]
    bad = [lid for lid in ids if not await one(client, lid)]
    if bad: sys.exit("not recorded: " + " ".join(bad))

if __name__ == "__main__": asyncio.run(main())
