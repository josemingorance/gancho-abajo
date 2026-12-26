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
ACTOR = ("Eres {who}. Hablas por la radio de un portaaviones con el piloto del caza Tres cero uno. Esto es una interpretación, no una lectura: "
         "actúa con toda tu personalidad, con naturalidad, intención y ritmo de radio militar, como alguien que lleva años haciendo esto. "
         "Te doy tu frase entre comillas angulares y, detrás, una acotación entre paréntesis sobre cómo decirla. "
         "Di solo la frase, una vez y tal cual está escrita, sin leer la acotación ni añadir nada.")
# voice, and who they are: the character is what gives the line its life
CAST = {
    "lso": ("Fenrir", "el teniente de navío Íñigo Salcedo, «Pala», oficial de señales de apontaje: sevillano, con acento andaluz, socarrón y tranquilo "
                      "hasta que hay peligro; entonces manda a gritos, cortante, sin dudar"),
    "cat": ("Zephyr", "la alférez de navío Marta Ibarra, «Chispa», oficial de catapulta: madrileña, joven, rápida y con guasa; trabaja al lado de los motores "
                      "y habla alto, con energía y una sonrisa en la voz"),
    "boss": ("Charon", "el capitán de fragata Andrés Quiroga, «Jefe», jefe de vuelo en la torre: gallego, veterano, voz grave y cascada, seco y con retranca; "
                       "habla sin prisa porque no la necesita"),
    "ctl": ("Aoede", "la brigada Lucía Ferrer, controladora de aproximación: canaria, con acento canario suave, serena, cercana y precisa; "
                     "transmite calma incluso cuando da una mala noticia"),
}
LINES = {
    "lso-balon": ("lso", "Bola, recibido.", "tranquilo y seco, de trámite"), "lso-motor": ("lso", "¡Motor, motor!", "gritando, urgente"),
    "lso-alto": ("lso", "Vas alto.", "aviso corto, sin alarma"), "lso-izquierda": ("lso", "Ven a la izquierda.", "corrigiendo, firme"),
    "lso-derecha": ("lso", "Ven a la derecha.", "corrigiendo, firme"), "lso-lento": ("lso", "Vas lento.", "aviso serio"), "lso-rapido": ("lso", "Vas rápido.", "aviso corto"),
    "lso-gancho": ("lso", "¡Gancho, gancho! ¡Baja el gancho!", "apremiando, incrédulo"), "lso-fuera": ("lso", "¡Al aire, al aire, al aire!", "orden a gritos, sin discusión"),
    "lso-bolter": ("lso", "¡Bolter, bolter! ¡Motor a fondo y otra vuelta!", "gritando y animando"),
    "cat-ready": ("cat", "¡Tres cero uno, en tensión! Motor a tope y me saludas.", "gritando por encima del ruido de los motores, con ganas"),
    "cat-salute": ("cat", "¡Saludo recibido! ¡Agárrate!", "rápida y divertida"), "cat-parked": ("cat", "Tres cero uno, en la catapulta. Te rearmamos en un momento.", "resuelta, de buen humor"),
    "boss-air": ("boss", "Tres cero uno, en el aire. Buen despegue.", "sobrio, aprobando"), "boss-hunt": ("boss", "Tres cero uno, en el aire. Buena caza, y tráemelo entero.", "grave, con un punto de retranca"),
    "boss-trap1": ("boss", "Tres cero uno a bordo, cable uno. Por los pelos.", "seco, con sorna"), "boss-trap2": ("boss", "Tres cero uno a bordo, cable dos. Vale.", "conforme, sin entusiasmo"),
    "boss-trap3": ("boss", "Tres cero uno a bordo, cable tres. Así se hace.", "satisfecho, casi orgulloso"), "boss-trap4": ("boss", "Tres cero uno a bordo, cable cuatro. Un poco largo.", "tranquilo, medio reproche"),
    "boss-raid": ("boss", "¡Atención! Bombarderos rumbo al barco.", "alerta, grave y rápido"), "boss-sunk": ("boss", "¡Blanco hundido! Buen trabajo, tres cero uno. Vuelve a casa.", "contento a su manera, contenido"),
    "ctl-ball": ("ctl", "Tres cero uno, a una milla. Canta la bola.", "serena y precisa"), "ctl-fuel": ("ctl", "Tres cero uno, vas justo de combustible. Vuelve a casa ya.", "tranquila pero insistente"),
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
    who, text, how = LINES[lid]; voice, role = CAST[who]
    cfg = types.LiveConnectConfig(
        response_modalities=["AUDIO"], system_instruction=ACTOR.format(who=role), output_audio_transcription=types.AudioTranscriptionConfig(),
        speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice))))
    for attempt in range(8):
        pcm, heard = bytearray(), ""
        try:
            async with client.aio.live.connect(model=MODEL, config=cfg) as live:
                await live.send_realtime_input(text="«%s» (%s)" % (text, how))
                async for msg in live.receive():
                    sc = msg.server_content
                    if sc and sc.output_transcription and sc.output_transcription.text: heard += sc.output_transcription.text
                    if sc and sc.model_turn:
                        for part in sc.model_turn.parts:
                            if part.inline_data: pcm += part.inline_data.data
                    if sc and sc.turn_complete: break
        except Exception as e:                           # a dropped line is only one more take
            print("  again:", lid, type(e).__name__); await asyncio.sleep(2); continue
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
