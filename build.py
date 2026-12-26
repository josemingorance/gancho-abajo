# Puts the page together from the parts in src. Usage: python3 build.py [output.html] [--debug]
import os,re,sys
HERE=os.path.dirname(os.path.abspath(__file__))
R=lambda f: open(os.path.join(HERE,'src',f),encoding='utf-8').read()
css=R('style.css')
assert css.count('{')==css.count('}')
desc=('Gancho abajo es un simulador de piloto de portaaviones en primera persona, con física de vuelo realista. Desde la cabina de un caza naval, el jugador sale por la catapulta, vuela con palanca, motor, pedales, tren, flaps y gancho, '
 'ataca al portaaviones rival con cohetes, bombas y cañón y vuelve a apontar en cubierta oblicua siguiendo la bola y el ángulo de ataque, con el oficial de señales puntuando cada pasada. Mundo 3D de mar y cielo, visor verde e instrumentos. '
 'Teclado, ratón, joystick, mando o móvil. Simulador de vuelo, apontaje, aviones navales, un jugador contra la máquina.')
head=f'''<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Gancho abajo</title>
<meta name="claude:search" content="{desc}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=B612:wght@400;700&family=B612+Mono:wght@400;700&family=Saira+Stencil+One&display=swap" rel="stylesheet">
<style>
{css}</style>
</head>
<body>
'''
sim,gfx,ui=R('sim.js').strip(),R('gfx.js').strip(),(R('ui1.js').rstrip()+'\n'+R('ui2.js').rstrip()+'\n'+R('ui3.js').rstrip()).strip()
for name,t in (('sim',sim),('gfx',gfx),('ui',ui)): assert '</script' not in t,name
page=head+R('body.html')+f'\n<script id="sim">\n{sim}\n</script>\n<script id="gfx">\n{gfx}\n</script>\n<script>\n{ui}\n</script>\n</body>\n</html>\n'
ids=re.findall(r'\bid="([^"]+)"',R('body.html')); dup={i for i in ids if ids.count(i)>1}
used=set(re.findall(r"\$\('([^']+)'\)",ui))|{x for a in re.findall(r"of \[((?:'[a-z0-9-]+',? ?)+)\]\) \$\(id\)",ui) for x in re.findall(r"'([^']+)'",a)}
print('duplicated ids',dup,'| used but missing',sorted(used-set(ids)))
if '--debug' in sys.argv:
    k=ui.rindex('})();'); hook='  window.T = { get s() { return state; }, set s(v) { state = v; prev = null; }, ui, look, view, fx, hand, keys, begin, setPaused, updateDom, showCards, get meta() { return meta; }, get cam() { return cam; }, mouse, joy, touch, tilt, pad, latch, handleEvents, startDemo, Snd, get hot() { return spots; }, get tips() { return tips; }, switchAt, tipAt };\n'
    page=page.replace(ui,ui[:k]+hook+ui[k:])
# every script must at least parse: a page that does not is never written
import shutil,subprocess,tempfile
if shutil.which('node'):
    for name,t in (('sim',sim),('gfx',gfx),('ui',ui)):
        with tempfile.NamedTemporaryFile('w',suffix='.js',delete=False,encoding='utf-8') as f: f.write(t)
        r=subprocess.run(['node','--check',f.name],capture_output=True,text=True); os.unlink(f.name)
        if r.returncode: sys.exit('syntax error in '+name+':\n'+r.stderr[:600])
else: print('node not found: scripts not checked')
out=next((a for a in sys.argv[1:] if not a.startswith('--')),os.path.join(HERE,'index.html'))
open(out,'w',encoding='utf-8').write(page); print(len(page.encode()),'bytes',page.count('\n'),'lines')
