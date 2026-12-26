# Gancho abajo

Simulador de caza embarcado en primera persona, para un jugador contra la máquina. Sales por la catapulta, atacas al portaaviones rival, vuelves con el combustible que te quede y te enganchas a tu cubierta.

**Jugar:** https://josemingorance.github.io/gancho-abajo/

El avión se mueve por las fuerzas que recibe: pesa, tarda en responder, pierde velocidad en los virajes y se cae si le falta aire. Hay tres maneras de volar:

- **Misión.** Oleadas de barcos rivales, bombarderos contra el tuyo y una caja para mejorar el avión en el hangar.
- **Escuela de apontaje.** Empiezas en la senda, a una milla del barco, y repites la pasada las veces que quieras. También puede empezar en el circuito completo.
- **Vuelo libre.** El avión, el barco y nada más. Eliges dónde empiezas (en la catapulta, en el aire a cinco millas o ya en final), el estado del mar y la hora del día. En el aire, `R` te devuelve al punto de salida.

La versión anterior, de corte arcade, está en `arcade.html`. Las dos comparten la caja y las mejoras. Si juegas a la antigua, los ajustes nuevos (ayuda, palanca y joystick) vuelven a su valor inicial.

## Mandos

| Tecla | Acción |
| --- | --- |
| `↓` `↑` | Palanca: `↓` tira y sube el morro, `↑` empuja (se puede invertir) |
| `←` `→` | Palanca: alabeo |
| `W` `S` | Motor. Hace tope al 80 %; suelta y vuelve a pulsar `W` para la poscombustión |
| `A` `D` | Pedales. En cubierta giran la rueda de morro |
| `,` `.` | Compensador: cambia el ángulo de aproximación |
| `B` | Aerofreno en vuelo, frenos en cubierta |
| `G` · `F` · `H` | Tren · flaps (arriba, medio, todo) · gancho |
| `Intro` | Saludar, para que dispare la catapulta |
| `T` | Ayuda de apontaje. Con el avión limpio, mantiene la velocidad |
| `Espacio` · `X` | Disparar o soltar · cambiar de arma (`1` cañón, `2` cohetes, `3` bombas) |
| `C` · `Z` | Mirar a tu barco · zoom |
| `V` | Cámaras: cabina, persecución, pasada y cubierta |
| `Y` | Apontaje automático: el avión vuelve, aterriza y rueda a la catapulta |
| `N` | Mapa grande: barcos, bombarderos, antiaérea y ruta de aproximación |
| `L` | Etiquetas con el nombre de cada instrumento |
| `R` · `J` | Remolque a la catapulta, u otra pasada en la escuela · vaciar combustible |
| `M` | El ratón pasa a ser la palanca |
| `P` · `K` | Pausa · hoja con todos los mandos |

- **Ratón.** Los interruptores de la cabina se accionan con un clic: tren, flaps, gancho, ayuda, arma, vaciado, catapulta y apontaje automático. Al pasar por encima, cada mando e instrumento dice qué es. Arrastrar sirve para mirar alrededor y un clic en vacío devuelve la vista al frente.
- **Ratón como palanca.** Con `M`, el movimiento es la palanca, la rueda es el motor, el botón izquierdo dispara y el derecho cambia de arma.
- **Mando de Xbox** (o cualquiera que el navegador reconozca como estándar). Conéctalo por cable o Bluetooth y pulsa un botón con el juego delante. Se puede jugar entero sin teclado ni ratón:

  | Mando | Acción |
  | --- | --- |
  | Palanca izquierda | Palanca de vuelo; en cubierta gira la rueda |
  | Palanca derecha | Mirar alrededor; pulsada, zoom |
  | `RT` · `LT` | Motor arriba y abajo. Hace tope al 80 %: suelta y vuelve a apretar `RT` para la poscombustión |
  | `LB` · `RB` | Pedales |
  | `A` | Disparar; en la catapulta, saludar |
  | `B` · `X` · `Y` | Aerofreno y frenos · cambiar de arma · apontaje automático |
  | Cruceta | `↑` tren · `↓` flaps · `←` gancho · `→` ayuda |
  | `Vista` · `Menú` | Cámaras, y mantenida, el mapa · pausa |
  | Palanca izquierda pulsada | Remolque, o volver a empezar en la escuela y en vuelo libre |

  En la portada, `A` empieza la misión, `X` la escuela e `Y` el vuelo libre. El mando vibra en la catapulta, al enganchar y al disparar.
- **Joystick.** Conéctalo y pulsa un botón. En `K` se ven sus ejes y botones y se cambia cualquiera, también los del mando.
- **Pantalla táctil.** Aparecen una palanca, una barra de motor y los botones. Funciona, pero el juego está pensado para ordenador.

### Pilotar inclinando el móvil

El botón «Inclinación», en la portada y en la pausa, o «Inclinar», junto a los botones táctiles, convierte el teléfono en la palanca. El navegador pide permiso para usar el sensor de movimiento.

- Gíralo como un volante para virar: el avión toma la inclinación que le des, y con el móvil nivelado vuela con las alas niveladas.
- Inclina hacia ti la parte de arriba para subir el morro y aléjala para bajarlo. El interruptor que invierte la palanca no cambia esto.
- La postura en la que lo sujetas al activarlo es el centro. «Centrar» vuelve a tomarla cuando quieras.
- Solo funciona con el juego abierto desde un enlace `https` en el navegador del móvil.
- En Android, ponlo en horizontal y bloquea entonces la rotación. En iPhone el bloqueo solo fija la vertical: déjalo quitado para jugar en horizontal.

## Una salida completa

Arriba a la izquierda tienes siempre el **objetivo**: qué toca hacer, hacia qué lado girar y a cuántas millas está. Una aguja lo señala, y en el mundo lo marca un recuadro con su nombre o, si queda fuera de la vista, una flecha en el borde de la pantalla.

Arriba a la derecha hay un **minimapa** con el morro hacia arriba. Con `N`, o pulsándolo, se abre el mapa grande con el norte arriba: tu barco y su ruta de aproximación, el rival con el alcance de su antiaérea, los bombarderos y la línea hasta tu objetivo. El juego no se detiene mientras lo miras.

1. **Catapulta.** Flaps en medio, motor al tope y `Intro` para saludar. La oficial de catapulta te devuelve el saludo, toca la cubierta y señala a proa: entonces sales. Ya en el aire, tren y flaps arriba.
2. **Ataque.** El aro del visor marca dónde caerá la bomba o el cohete si lo sueltas en ese instante. El barco rival dispara a partir de unos cuatro kilómetros.
3. **Vuelta.** A tres millas por popa, baja de 250 nudos: tren, dos toques de flaps y gancho.
4. **Senda.** La palanca fija el ángulo de ataque, 8,1 grados, y el motor manda en la altura. La bola ámbar entre las luces verdes indica que vas en la senda. Las turbinas tardan, así que hay que adelantarse.
5. **Eje.** La pista está girada 9 grados a la izquierda y el barco avanza, así que se te va hacia la derecha. Se corrige con alabeos pequeños.
6. **Toma.** Al tocar, motor a fondo. Si ningún cable te para, vuelves al aire. Si el oficial dice «¡Al aire!», se obedece.

El oficial de señales pone nota a cada pasada. El cable que se busca es el tercero.

En la pausa, «Que vuele el piloto automático» hace la salida entera con los mismos mandos que tú. Esa misión no suma a la caja.

### Ayudas

De entrada el gas va solo. `T` elige entre apontar a mano, con gas automático, o con gas y senda. Las dos ayudas se inspiran en sistemas que llevan los cazas embarcados de verdad.

Si un día no te apetece apontar, `Y` o el interruptor «AUTO» de la cabina lo hacen por ti: el avión vuelve al barco, baja por la senda, engancha y rueda hasta la catapulta. Cualquier mando te lo devuelve.

## A bordo

La cubierta tiene su gente, con el color de jersey de cada oficio, y cuatro voces por radio. Todos son inventados.

- **Torre**: capitán de fragata Andrés Quiroga, «Jefe». Gallego, veterano y seco. Manda en la cubierta de vuelo.
- **Catapulta**: alférez de navío Marta Ibarra, «Chispa». Madrileña y rápida. De amarillo, delante y a tu derecha.
- **Señales**: teniente de navío Íñigo Salcedo, «Pala». Sevillano, tranquilo hasta que hay peligro. En su plataforma de popa, te habla en la senda y pone nota.
- **Control**: brigada Lucía Ferrer. Canaria y serena. Te recoge a una milla y vigila tu combustible.

La radio se oye con voces grabadas, una por personaje, pasadas por un filtro de radio. Son voces sintéticas: están en `voz/` y se graban con `tools/voces.py`, que usa las voces de Gemini y necesita una clave propia. El juego solo reproduce los archivos; no lleva ninguna clave ni llama a ningún servicio. Si no cargan, lee la voz del propio ordenador.

## Lo que viene

- Un modo historia con misiones encadenadas.
- Compañeros de escuadrilla en el aire y más vida en cubierta.

## Qué simula

- Un cuerpo rígido con seis grados de libertad, calculado 240 veces por segundo: sustentación, resistencia, empuje, peso e inercias.
- Mandos eléctricos con límite de 7,5 g, y otra ley distinta con los flaps fuera.
- Atmósfera que pierde densidad con la altura, resistencia cerca de la velocidad del sonido y entrada en pérdida con vibración.
- Turbinas que tardan en acelerar y gastan según lo que empujan. A fondo sin poscombustión hay para unos 25 minutos; con ella, para unos ocho.
- Peso que baja al gastar combustible y armas, y que cambia la velocidad de aproximación.
- Visión que se estrecha con las g y pérdida de consciencia si te pasas.
- Barco que navega y cabecea con la mar, viento sobre cubierta, aire revuelto detrás de la popa, tren con amortiguadores, cuatro cables y catapulta.
- Sistema óptico de apontaje, luces de ángulo de ataque y un oficial que habla y califica.
- Proyectiles con su propia trayectoria.

A la vista: sombras del sol sobre la cubierta y los aviones, pintura desgastada, cabina de cristal con su piloto, mar con reflejo del cielo, brillo del sol y borreguillos, y un portaaviones con cables, pasarelas, tractores, grúa y antenas.

## Qué no simula

- Los aviones y los barcos son inventados. Las cifras se acercan a las de un caza embarcado de los años ochenta, pero no reproducen ninguno.
- No hay misiles, radar, averías, repostaje en vuelo, noche ni mal tiempo.
- La munición, el blindaje y el dinero siguen reglas de juego.
- No sirve para aprender a volar.

## De dónde salen las cifras

Fuentes públicas consultadas en diciembre de 2026. Las ecuaciones están escritas para este juego, sin código ajeno.

- [Modelo de un caza embarcado y su aproximación al barco](https://arxiv.org/pdf/1901.07951)
- [Empuje y dimensiones de la familia de motores F404](https://www.geaerospace.com/sites/default/files/2022-01/F404%20Family%20Data%20Sheet_UPDATED.pdf)
- [Ángulo de ataque y velocidad de aproximación](https://apps.dtic.mil/sti/pdfs/ADA239511.pdf)
- [Aire revuelto detrás del barco](https://apps.dtic.mil/sti/pdfs/ADA527798.pdf)
- [Sistema óptico de apontaje](https://www.airspacemag.com/how-things-work/the-meatball-8421491/)
- [Aceleración de la catapulta](https://pumas.nasa.gov/sites/default/files/examples/03_23_02_1.pdf)
- [Ayudas modernas de apontaje](https://news.usni.org/2016/06/30/navys-magic-carpet-simplifies-carrier-landings-interim-fielding-fall)
- [Capacidad de viraje, citada en un foro](https://forum.warthunder.com/t/f-a-18-hornet-legacy-history-performance-discussion/3725?page=4). Es la fuente más floja de la lista.

## Detalles

- El juego es un único archivo, `index.html`, sin dependencias, más las grabaciones de `voz/`. Se abre directamente en cualquier navegador con WebGL.
- Las fuentes están en `src/`. `python3 build.py` las junta en `index.html`, y las pruebas de `tests/` se lanzan con Node, por ejemplo `node tests/phys.js`.
- Ajusta solo la nitidez si la gráfica del equipo no da abasto. Con poca batería, algunos navegadores limitan las páginas a 30 imágenes por segundo.
- El progreso (caja, mejoras, mejor misión y ajustes) se guarda solo en tu navegador, con `localStorage`. El juego no envía datos a ningún servidor.
- Las tipografías se cargan desde Google Fonts. Sin conexión se usan las del sistema.

No se ha elegido licencia para este repositorio.
