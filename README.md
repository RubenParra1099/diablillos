# BoxScore MX

Plataforma para capturar box scores de béisbol (tradicional y categoría Chupón) y llevar las estadísticas de bateo, pitcheo y fildeo del equipo, con indicadores sabermétricos, proyecciones, MVP por juego, tarjetas para compartir, fichas de jugador y reportes en PDF. Se puede instalar en el celular y capturar sin señal.

## Cómo está armado

- `index.html` · la aplicación: pantallas, PDF, tarjetas, inicio de sesión y panel de administración.
- `js/calc.js` · los cálculos sin pantalla: estadísticas, wOBA, MVP, turno por turno, reglas de lanzamientos y descanso, lectura de jugadas, cumpleaños. Lo usan la app y las pruebas.
- `api/data.js` · función de Vercel que guarda y lee los datos en **Postgres** y controla usuarios y permisos.
- `sw.js`, `manifest.webmanifest`, `icon*.png`, `icon.svg` · app instalable y disponible sin señal.
- `tests/` · pruebas automáticas (ver abajo).
- `package.json` · dependencia `pg` para Postgres; `@electric-sql/pglite` solo para las pruebas.

## Navegación

Cuatro grupos arriba y sus secciones abajo:

| Grupo | Secciones |
|---|---|
| Juego | Box score (captura) · Juegos (lista, resumen, MVP y **contra cada rival**) · Posiciones |
| Estadísticas | Bateo · Pitcheo (con **¿quién puede lanzar hoy?**) · Fildeo (con **reparto del tiempo de juego**) |
| Análisis | Indicadores · Proyección |
| Equipo | Roster · Admin |

El selector **Temporada** del encabezado filtra todos los módulos por año (o "Carrera completa"). La Proyección siempre usa todas las temporadas.

## Módulos

- **Box score**: hoja de anotación por turno (en cada turno se puede **tocar el campo donde cayó la bola**; la app sugiere la jugada; en Gold y Pro, un toque opcional para la **calidad del contacto**: Fuerte, Regular o Débil, y la ventana avisa si es **turno de calidad**), lanzadores (incluye **LZ**, lanzamientos), defensiva y validaciones. El juego en curso se guarda en el teléfono en cada cambio; si se cierra la página, al volver se ofrece continuarlo. Avisa si un pitcher pasa el máximo de lanzamientos de su edad o no ha cumplido su descanso.
- **Juego en vivo**: botón **En vivo** en el Box score. El coach crea un enlace del equipo (`/?v=…`) y marca **Transmitir este juego**; mientras captura, los papás ven sin usuario: una barra fija con el marcador, la entrada, los outs y los corredores; el campo con nuestra defensiva (cuando el rival batea) o los corredores y el bateador (cuando batea el equipo); un cartel con el último batazo grande (home run, el que nos pone al frente o empata, triple o de 2+ carreras); quién está al bat y quién sigue; **Mi jugador** (cada papá elige a su hijo una vez, se guarda en su teléfono, y la página le avisa cuando está en espera o al bat); las jugadas turno por turno con filtro de "Carreras"; el marcador por entrada y los lanzamientos de nuestro pitcher. El campo (el mismo de la transmisión de la pizarra y la multipantalla, `lvField`) se dibuja al estilo de las apps de anotación: pasto con franjas de podado, cuadro de tierra, líneas de foul, cada fildeador con su nombre, posición y número en su lugar, los corredores como fichas en su base y el bateador junto a home. La página se actualiza sola cada 8 segundos y, al guardar el juego, queda como final. Los niños aparecen con su nombre y la inicial del apellido. Si no se lleva la hoja del rival, sus entradas salen como "N carreras en la entrada".
- **Posiciones**: módulo aparte en el inicio de la plataforma (tarjeta con los líderes de cada zona, abierta para todos los usuarios) y sección **Juego › Posiciones** dentro de cada equipo con paquete **Pro**. Tabla de posiciones por zona con logotipo y colores de cada club, tarjeta del líder de cada zona, JG, JP, PCT, JV, últimos 10, racha y línea de playoffs. Por ahora muestra una **LMB 2026 simulada** (Unión Laguna líder del Norte, Diablos Rojos del Sur) que está en `js/posiciones.js`; los logotipos son de lmb.com.mx y están en `img/lmb/`, y los colores se sacaron de cada logotipo. El orden y los JV los calcula `standings()` en `js/calc.js`. Los **20 clubes** tienen roster y se abren desde su nombre en la tabla o desde la tarjeta del líder: franja con los colores del club, líderes del equipo (AVG, HR, RBI, SB, ERA, G, K, SV), y tablas de bateo y pitcheo con totales, ordenables por cualquier columna. Los nombres son el roster real publicado en lmb.com.mx; las estadísticas son **simuladas** (60 juegos, los G-P de los pitchers suman el récord del club) y están en `js/rosters.js`. Ese archivo lo genera `node tools/gen-rosters.cjs` a partir de `tools/lmb-rosters.json` (los rosters de lmb.com.mx); Unión Laguna y Diablos tienen perfiles hechos a mano y los demás se perfilan solos según su porcentaje en la tabla. El azar tiene semilla fija, así que siempre salen los mismos números. Para actualizar un roster se edita el JSON y se vuelve a correr el script. Arriba de la tabla hay un **buscador de jugadores** de los 20 equipos (por nombre o número, y por posición: lanzadores, receptores, cuadro, jardineros, bateador designado), y el roster de cada club se puede **filtrar** igual; los líderes y los totales del club siguen siendo de todo el equipo. Al tocar un jugador se abre su **ficha** con su foto, los colores del club, sus números y un enlace a su página en lmb.com.mx. Las fotos son las de lmb.com.mx: las sirve `img.mlbstatic.com` con el ID de MLB de cada jugador (`mlb` en `js/rosters.js`), que baja `node tools/fetch-lmb-ids.cjs` a `tools/lmb-ids.json`; si un jugador no tiene foto sale la silueta genérica. Se cargan de internet, así que sin señal no aparecen. Mientras se ve el roster de un club, el **encabezado** de la app cambia al del club: su logotipo, su nombre con el estilo de letra más parecido al de su uniforme (`short` y `font` en `js/posiciones.js`), sus colores y su récord; al salir vuelve el del equipo o el de la plataforma. Si se consigue el archivo original de las letras de un club, se guarda en `img/lmb/wm/<ab>.png` y se agrega `wm: true` a ese club.
- **Pizarra en vivo** (demostración): módulo aparte en el inicio de la plataforma y **Juego › Pizarra** dentro de los equipos Pro. Simula una jornada de la LMB con 10 juegos (Sultanes @ Unión Laguna abre la pizarra, y la Laguna siempre va ganando) turno por turno con los rosters reales: marcador con carreras, hits y errores, entrada, outs y corredores. Al tocar un juego se abre su **transmisión**: encabezado con los dos clubes, barra del marcador, campo con la defensiva, los corredores y el bateador, al bat contra el pitcher con sus fotos, marcador por entrada, cada jugada narrada y el box score de los dos equipos. **Transmitir este juego** da un enlace (`/#juego-UL`, con la clave del equipo local) para compartir. La **multipantalla** muestra a la vez los juegos marcados con ☆. La simulación depende solo del reloj (`js/pizarra.js`: una jugada cada 14 segundos, unos 19 minutos por juego), así que todos los que la ven, y quien abra el enlace, ven lo mismo al mismo tiempo, como una transmisión; al terminar, cada juego queda unos minutos como Final y empieza otro. La transmisión tiene dos pestañas: **En vivo** y **Box score**. El box score se llena con cada jugada: marcador por entrada, bateo, pitcheo y fildeo de los dos equipos (al final, con ganador, perdedor y salvamento; las carreras se cargan al pitcher que puso al corredor en base, las limpias no cuentan las del que se embasó por error ni las que entran en una jugada de error, y salen golpeados, bateadores enfrentados, lanzamientos y strikes; el fildeo da PO, A, E y DP a cada jugador según la jugada anotada: 6-3, F8, 3U, 6-4-3, E5, el ponche al receptor y el atrapado robando, con `pzFielding`; los outs en el corrido que marca el anotador no tienen fildeador) y la **hoja de anotación** de cada equipo con los rombos de la app (`diamondSVG`), la jugada del scorer (6-3, F8, L6, E5…), el out, las impulsadas y hasta qué base llegó cada bateador (`pzSheet` y `pzDecisions` en `js/pizarra.js`). **Cada turno se abre**: al tocar un rombo de la hoja, una jugada de la lista o los turnos de hoy del bateador, se abre la ventana del turno con el bateador y el pitcher, el resultado y la narración, el rombo, la jugada, hasta dónde llegó, el out y las CI, la **secuencia de lanzamientos** (tipo, velocidad, resultado y cuenta), la **zona de strike** con cada lanzamiento numerado, **dónde cayó la bola** (aproximado por la jugada, como en el mapa de batazos), cómo estaban y cómo quedaron los outs, las bases y el marcador, sus otros turnos del juego y botones al turno anterior y al siguiente. Los lanzamientos se simulan con el repertorio de cada pitcher y siempre son los mismos para el mismo juego (`pzPitches`); el pitcheo del box score muestra los lanzamientos (NP) de cada uno. En la pestaña Box score hay dos descargas: **Hoja de anotación oficial (PDF)**, una página por equipo con casillas grandes (número, nombre, posición y con qué mano batea cada jugador), carreras, hits y errores por entrada, los lanzadores rivales con su decisión, líneas para el anotador oficial, la firma y la hora, y la simbología; y **Box score (PDF)**, con los logos y colores del club local, la pizarra, el bateo y pitcheo y la hoja de anotación de cada equipo (con `pdfDiamond`). En la pizarra, **Pizarra (PDF)** baja en una hoja carta los 10 juegos de la jornada con su marcador por entrada, carreras, hits y errores, y quién batea y quién lanza (o las decisiones si ya terminó). En el roster de cada club, arriba, la tarjeta **Juego de hoy** muestra su juego en vivo con los botones **Ver transmisión** y **Box score**. Cuando haya juegos reales, la pizarra se puede alimentar con las capturas en vivo del box score en lugar de la simulación.
- **Juego anotado en vivo** (demostración de cómo se anota): en la pizarra, el administrador o el supervisor tocan **Anotar juego en vivo**, eligen visitante y local de los 20 clubes, las entradas (9, 7 o 5), el estadio, los 9 bateadores y el abridor de cada uno, y anotan **lanzamiento por lanzamiento**: tocan en la zona por dónde pasó (opcional; si no, se aproxima por el tipo), el tipo de lanzamiento del repertorio del pitcher y la velocidad (opcionales) y si fue bola, strike cantado, strike tirándole, foul, en juego o golpe. La cuarta bola, el tercer strike y el golpe se anotan solos. Con la bola en juego se **toca el campo donde cayó** (sugiere la jugada: 8, F9, 6-3…), se elige el resultado (sencillo, doble, triple, jonrón, out, doble play, fly de sacrificio, error) y a dónde llegó cada corredor (con un destino sugerido que se corrige), con las CI y la narración antes de anotar. También: robo y atrapado robando, cambio de pitcher, **sustitutos** (bateador emergente desde la tarjeta del bateador, corredor emergente desde Corredores, que toma su lugar en la base, y cambio defensivo en cualquier turno del orden de los dos equipos, con su deshacer; solo entran jugadores de la banca que no han jugado; el que entra toma la posición del que sale, o la que se elija, y **Cambiar posición** mueve a cualquiera; si la posición estaba ocupada, los dos se intercambian. El campo de la transmisión usa la posición del juego y el box score la muestra como en MLB: BE-3B, CE, SS-2B), deshacer lanzamiento, deshacer jugada, terminar el juego y quitarlo de la pizarra. El juego toma el lugar destacado de la pizarra (los clubes que jugaban en otro juego cambian con los que salen) y termina solo como en un juego real (el local adelante en la última entrada o una entrada extra ganada). Todos lo ven sin usuario en la pizarra, la transmisión (`/#juego-<local>`), la multipantalla y el overlay: la transmisión agrega **Turno en curso** (la cuenta y cada lanzamiento en la zona, como se van marcando) y **Último batazo** (dónde cayó, con su trayectoria), y el box score, la hoja, la ventana de cada turno y los PDF se llenan con lo anotado. Cada cambio se sube al servidor (tabla `bs_demo`, operación `demoPut`, solo administrador o supervisor) y los demás lo leen con `GET /api/data?demo=1` cada 2.5 segundos (el overlay cada 2). El motor está en `js/pizarra.js` (`pzMan*`) y produce las jugadas con la misma forma que la simulación; el anotador está en la vista `pzanota` de `index.html`. Los sustitutos salen en el box score, la hoja y los PDF en su propio renglón debajo del titular (la hoja numera solo a los titulares), y en las jugadas de la transmisión como "Cambio"; los turnos, hits y carreras son de quien los hizo. Al deshacer una jugada se deshacen también los cambios hechos después de ella. No hay avances por lanzamiento descontrolado o balk, ni el emergente a media cuenta (se elige antes del primer lanzamiento).
- **Juegos**: lista con MVP, resumen del juego, **Compartir resumen** (texto listo para WhatsApp), tarjeta MVP y reporte por rival.
- **Turno de calidad (QAB)**: cuenta el hit, la base por bolas o golpe, el sacrificio, la impulsada y el contacto fuerte aunque sea out. En **Bateo** salen las columnas QAB% y Fuerte% (cuando el equipo ya marca el contacto) y alertas: el niño que le pega fuerte pero batea bajo, y el que va a la alza en sus últimos 3 juegos.
- **Indicadores**: récord esperado, valor del primer turno de la entrada, OBP por outs, eficiencia para anotar, carreras por entrada, wOBA/wRAA, alertas de BABIP, ERA contra FIP, DER, **hacia dónde batean**, **producción por lugar en el orden**, lineup sugerido y alertas para el coach. Cada indicador tiene su botón **?** con qué mide, cómo se mide y cómo leerlo.
- **Proyección**: al elegir un jugador, su rendimiento más probable y su **mapa de batazos** (un punto por batazo, color y forma por resultado) con la **distribución por jardín** sobre el campo y en barras. También va en el PDF de proyección.
- **Ficha del jugador**: números, **en qué terminan sus turnos** (hits, bases por bolas, sacrificios, outs y ponches, y cómo se reparten sus hits), **tendencias** comparadas con el equipo (racha, poder, ponches, ojo, velocidad, dirección y situación; en el enlace para papás no salen las de "atención"), **tipo de batazo** (rodados, elevados y líneas, sacado de la jugada anotada), **calidad del contacto** (% de contacto fuerte, turnos de calidad, AVG según el contacto y turnos de calidad por juego; desde 8 batazos marcados), **evolución** (últimos 3 juegos), **metas**, **por situación**, **mapa de batazos**, juego por juego, tarjetas y **enlace para papás**.
- **Tarjetas**: cumpleaños (jugador, papás, redes), MVP (portada, marcador, medalla) y **tarjeta de temporada** del jugador (AVG, OBP, SLG, OPS y lo destacado; temporada y últimos 5 juegos), en imagen o PDF. La de temporada sale desde la ficha, el Roster y el enlace para papás.

## Torneos: juegos oficiales

Módulo **Torneos** en el inicio de la plataforma. Un juego oficial es de dos equipos de la plataforma, lo captura un **anotador oficial asignado** y tiene un solo box score.

- **Administración** (solo administradores): *Nuevo torneo* (nombre, categoría, entradas por juego, modalidad y equipos participantes) y *Programar juego* (número, fecha, hora, estadio, visitante, local y anotador oficial, que puede ser cualquier usuario activo, aunque no sea coach de ningún equipo).
- **Quién ve qué**: el administrador y el supervisor ven todos los torneos; los demás, los torneos de sus equipos y los que tienen juegos por anotar. Solo el anotador asignado (y el administrador) puede capturar un juego.
- **Captura**: el anotador usa la hoja de siempre. El local es "tu equipo" con su roster; en la hoja del visitante elige a cada bateador del roster real del otro equipo, y en **Lanzadores del visitante** pone quién lanzó y desde qué entrada (su IP, H, C, BB, K y HR salen de la hoja del local al bat). El avance se sube solo cada pocos segundos y el torneo muestra el juego **en vivo** con su marcador.
- **Cerrar juego oficial**: se arma el box score de cada equipo desde su lado (bateo, pitcheo, hoja de anotación de los dos, marcador por entrada, desempate) y se guarda en los juegos de los dos equipos (`<juego>_h` y `<juego>_a`). Cuentan en su temporada, estadísticas, fichas, MVP y PDF como cualquier juego, con la etiqueta **Oficial**. Los coaches no los pueden editar ni borrar (el servidor lo rechaza); el anotador los corrige con **Corregir** y se actualizan los dos.
- **Reglas del torneo** (en *Nuevo torneo* / *Editar torneo*; el botón *Usar reglas de Little League* las llena: 6 entradas, nocaut de 10 desde la 4ª, orden continuo, corredor en 2ª y topes por edad):
  - **Entradas por juego**. En la captura se pueden subir para entradas extra, nunca bajar de las del torneo.
  - **Nocaut**: X carreras de diferencia desde la entrada N (también si el local ya gana por esa diferencia al terminar la alta). La captura avisa que el juego terminó, marca si hay turnos anotados después, la nota del juego dice "Nocaut en la Nª" y el torneo lo muestra como "Final · nocaut". El cálculo es `mercyEnd` en `js/calc.js`.
  - **Orden al bat continuo**: la hoja abre con una fila por jugador del roster de cada equipo (hasta 30) y avisa quién falta en el orden y si alguien quedó como bateador designado.
  - **Corredor automático en 2ª en extras**: en las entradas extra el rombo ofrece el resultado **Corredor automático** (código `CA`), que no cuenta como aparición al plato ni turno al bat; si anota, su carrera cuenta.
  - **Topes de pitcheo**: sin topes, por la edad de cada lanzador (fecha de nacimiento del roster) o con la edad de la categoría. La sección **Control de pitcheo del torneo** de la captura muestra a los lanzadores de los dos equipos con sus lanzamientos de hoy contra su máximo y su descanso según lo que lanzaron en **los juegos anteriores del torneo** (no solo los de su equipo), y quién no puede lanzar hoy. Cerrar el juego con un lanzador fuera de la regla pide confirmación. Tablas de Little League / Pitch Smart (`pitchMax`, `restDays`).
- **Box score oficial completo**: en la captura, *Datos oficiales del juego* guarda los umpires (HP, 1B, 2B, 3B), la hora de inicio y de término (la duración sale sola, también si termina después de medianoche) y la asistencia. El resumen del juego, el portal y sus PDF llevan las **notas de cada equipo** como en MLB: 2B, 3B, HR con la entrada de cada uno, BT (bases totales), CI, FS, TS, BG, GIDP (batearon para doble play), BR, AR, E, DP y **dejados en base** (de la hoja: corredores que llegaron a base sin anotar ni ser out; en vivo no cuenta la media entrada en curso). Funciones `sheetNotes`, `boxNotes` y `gameInfo` en `js/calc.js`. La pizarra simulada también trae sus notas, la columna NP (lanzamientos) y la hora de inicio, la duración y la asistencia simuladas.
- **Firma y candado**: con el juego cerrado, el anotador lo **firma** desde la tarjeta del torneo. Firmado queda como el resultado oficial: ya no se puede capturar, corregir ni volver a cerrar (la API responde 423). Solo un administrador lo **desbloquea**, y tiene que escribir el motivo. El portal y su PDF dicen que el box score está firmado y cuándo (sin el nombre del anotador). Operaciones `tgameSign` y `adminTgameUnlock`.
- **Bitácora** (botón en cada juego, para el administrador, el supervisor y el anotador asignado): quién programó o cambió el juego (y qué campos), quién empezó la captura, quién lo cerró y con qué marcador, cada corrección (con el marcador anterior y el nuevo), la firma y cada desbloqueo con su motivo. Tabla `bs_audit`; no se edita ni se borra, ni siquiera al borrar el juego o el torneo. Operación `tgameAudit`.
- **Overlay para la transmisión de video** (OBS, vMix, Streamlabs): `/?ov=t:<juego>` para un juego oficial (el portal del torneo debe estar publicado; botón *Overlay* en cada juego), `/?ov=v:<enlace>` para el juego en vivo de un equipo (en la ventana *Juego en vivo*) y `/?ov=pz:UL` para la simulación (en *Transmitir este juego*). Se agrega como fuente de navegador de 1920×1080 con fondo transparente: marcador con los colores de cada equipo, entrada, bases, outs, la **cuenta en vivo** (si el anotador captura bola por bola), el pitcher con sus lanzamientos y la última jugada por 9 segundos. Opciones: `pos=bl|br|tl|tr|bc` (esquina), `size=0.6–2` (escala), `play=0` y `pit=0` para ocultar la jugada o el pitcher. Se actualiza cada 3 segundos.
- **Avisos de carreras y finales**: botón *Avisarme* en el portal, en el juego en vivo del equipo y en la pizarra (juegos con ☆). Con el permiso del navegador, el dispositivo avisa con cada carrera y al final, aunque la página esté en otra pestaña o minimizada; al tocar el aviso se abre el juego. No llegan con el navegador cerrado: eso requiere notificaciones push (llaves VAPID y un servicio de envío), pendientes.
- Borrar un juego o un torneo borra también sus copias en los equipos.
- **Portal público del torneo** (`/?t=<torneo>`): se activa en *Editar torneo* → *Publicar el portal del torneo*; la tarjeta del torneo muestra entonces *Abrir portal* y *Copiar enlace*. Cualquiera con el enlace lo ve sin cuenta y se actualiza solo cada 15 segundos. Pestañas: **Pizarra** (juegos en vivo con su entrada, próximos y resultados), **Calendario** (por día, con el resultado de cada juego), **Posiciones** (calculadas de los juegos cerrados: JJ, G, P, PCT, JV, carreras a favor y en contra, últimos 5 y racha) y **Líderes** (AVG, HR, CI, H, BR, OBP, ERA, G, K, SV, WHIP, IP; para AVG/OBP al menos 2 apariciones por juego de su equipo, para ERA/WHIP 1 entrada por juego). Cada juego abre su **box score**: el de los dos equipos si ya cerró (con su PDF) o la hoja en curso si va en vivo. El portal no muestra correos, anotadores, fotos ni fechas de nacimiento. En el servidor: `GET /api/data?tour=<id>` y `?tgame=<id>`, solo para torneos publicados.
- En el servidor: tablas `bs_tours` y `bs_tgames`; operaciones `tourList`, `tgameOpen`, `tgamePut`, `tgameFinal` y, para el administrador, `adminTourSave`, `adminTourDelete`, `adminTgameSave`, `adminTgameDelete`.
- **Probar en local**: `npm run dev` levanta la app con su API sobre un Postgres en memoria y datos de ejemplo (tres equipos de la LMB con sus rosters, un torneo y dos juegos). Entra con `admin@x.mx` o `anotador@x.mx`, contraseña `secreta123`. El torneo de ejemplo trae reglas, está publicado (la consola muestra el enlace del portal), tiene un juego cerrado (Laguna 5, Sultanes 2) y otro en vivo.

## Torneo Mazatlán (Pre-iniciación 5-6 años)

Modalidad **Torneo Mazatlán** en el Box score (y como modalidad por defecto del equipo en Admin). Sigue las reglas y los criterios de desempate del torneo:

- **5 entradas**; el juego es legal a partir de la 3a. La liga se llena sola con *Mazatlán Baseball Tournament*.
- **La media entrada se cierra con 10 bateadores o 3 outs**, lo que pase primero, y la siguiente la abre el que quedó en turno. La hoja marca qué turno abre cada entrada, raya las celdas fuera de orden y avisa del 10° bateador (debe anunciarse).
- Resultados permitidos: hit, error, bola ocupada, ponche (tirándole o cantado, por los 5 lanzamientos), out y doble play. No hay base por bolas, golpe, toque, pisa y corre ni robo de base. No hay lanzadores en la hoja.
- Cuadre: entradas sin cerrar, más de 10 bateadores o 3 outs, orden corrido, jugadas que no existen en el torneo y **mínimo 2 entradas a la defensiva por niño** (columna EC de Defensiva).
- **Desempate** si terminan empatados: A más outs a la defensiva, B menos ponches, C más hits, D más dejados en base, E más HR, F volado. Se calcula solo con las dos hojas; si no se lleva la hoja del rival o se va a volado, se elige en **Desempate** quién lo ganó y por qué criterio. El juego cuenta como ganado o perdido en récords, listas, resumen, en vivo y PDF (`g.tb`).
- El **logo del torneo** (`img/torneo-mazatlan.png`) sale en la captura, la lista de juegos, el resumen, los PDF del box score y de la hoja, las tarjetas MVP, el resumen para WhatsApp y la vista en vivo. Las estadísticas tienen el filtro **Torneo Mazatlán** y usan las columnas de categorías chicas (EB, BT, Contacto).
- Las reglas están en `js/calc.js` (`MZT`, `MZT_TB`, `mztTiebreak`).
- **Cerrar el torneo**: en **Admin › Equipos › Editar › Datos**, la casilla *Torneo Mazatlán cerrado*. Los juegos del torneo se siguen viendo y cuentan en estadísticas, PDF y tarjetas, pero nadie (ni el administrador) puede editarlos, borrarlos ni capturar nuevos; en la lista salen como **Cerrado**. El servidor lo revisa en cada escritura (`closed` en los datos del equipo). Para corregir algo, se quita la casilla, se corrige y se vuelve a marcar.

## Reglas de lanzamientos (Little League / Pitch Smart)

Máximo por día: 7-8 años 50 · 9-10 años 75 · 11-12 años 85 · 13-16 años 95 · 17-18 años 105.
Descanso (14 años o menos): 66+ lanzamientos 4 días · 51-65 3 · 36-50 2 · 21-35 1. De 15 a 18 años: 76+ 4 · 61-75 3 · 46-60 2 · 31-45 1.
La edad sale de la fecha de nacimiento del Roster. Están en `js/calc.js` (`PITCH_MAX`, `restDays`) por si la liga usa otra tabla.

## Paquetes por equipo (Básico, Gold, Pro)

Cada equipo tiene un paquete y una vigencia, según el análisis de pricing de Dugout Digital. El administrador los asigna en **Admin › Equipos › Editar › Datos**. Los roles de abajo dicen *quién* hace qué; el paquete dice *qué módulos* tiene el equipo.

| Módulo | Básico | Gold | Pro |
|---|---|---|---|
| Box score, lista de juegos, resumen y Compartir resumen | Sí | Sí | Sí |
| MVP por juego y tarjeta MVP | Sí | Sí | Sí |
| Roster y tarjetas de cumpleaños | Sí | Sí | Sí |
| Bateo, Pitcheo (¿quién puede lanzar hoy?), Fildeo | — | Sí | Sí |
| Ficha del jugador, metas y enlace para papás | — | Sí | Sí |
| Tarjeta de temporada, tendencias, en qué terminan sus turnos y tipo de batazo | Muestra | Sí | Sí |
| Calidad del contacto y turnos de calidad (QAB) | — | Sí | Sí |
| Juego en vivo para papás | — | Sí | Sí |
| Contra cada rival y reporte de temporada PDF | — | Sí | Sí |
| Indicadores, mapa de batazos, wOBA/FIP en la ficha, Proyección | — | — | Sí |
| Posiciones dentro del equipo | — | — | Sí |

- Un equipo nuevo empieza en **Gold** con seis meses de vigencia. Los equipos que ya existían antes de los paquetes quedaron en **Pro** y sin vencimiento.
- En Básico, el botón **Tarjeta** del Roster enseña la tarjeta de temporada del jugador con los números borrosos y cómo activar Gold.
- Los módulos fuera del paquete se ven en las pestañas con su etiqueta (GOLD o PRO) y muestran qué incluyen y cómo activarlos. Los juegos capturados siempre cuentan: al subir de paquete aparecen las estadísticas de toda la temporada.
- **Vigencia**: la licencia vale hasta la fecha indicada. Desde 15 días antes se avisa en el equipo. Al vencer, el equipo queda en solo lectura (Captura y Supervisor ya no guardan; el administrador sí) y los datos se conservan. El botón **+6 meses** renueva desde el vencimiento actual, o desde hoy si ya venció.
- El servidor bloquea el enlace para papás y el juego en vivo en Básico, y las escrituras con la licencia vencida.

## Usuarios y roles

| Rol | Alcance |
|---|---|
| Administrador | Ve, corrige y administra todo: crea equipos y usuarios y asigna roles. |
| Supervisor | Ve y corrige todos los equipos (captura y roster), pero no da de alta usuarios ni equipos. |
| Captura | Por equipo: captura box scores y edita el roster de ese equipo. |
| Lectura | Por equipo: solo ve estadísticas y PDF. |
| Papás (enlace) | Sin usuario: con el enlace de la ficha ven solo a su hijo. El coach lo crea y lo desactiva desde la ficha. |
| Papás (en vivo) | Sin usuario: con el enlace en vivo del equipo siguen el juego que se está capturando. Captura y Supervisor lo crean y lo desactivan desde el Box score. |

Un usuario puede tener acceso a varios equipos, con un rol distinto en cada uno. A un Supervisor o Administrador también se le pueden marcar **sus equipos**: no cambia sus permisos, pero se le abren primero y salen arriba en su selector. Los permisos se revisan en el servidor en cada consulta.

## Datos, sincronización y seguridad

- **Edición simultánea**: cada juego y jugador tiene una versión. Si otra persona guardó mientras editabas, la app muestra las dos versiones y deja elegir "Guardar la mía" o "Usar su versión".
- **Sin señal**: la app abre con la última copia descargada; lo que se guarda queda en cola en el teléfono y se sube solo al volver la conexión.
- **Sincronización ligera**: después de la primera carga, cada 45 segundos solo se descargan los registros que cambiaron.
- **Inicio de sesión**: 5 intentos fallidos por correo (o 20 por dirección IP) en 15 minutos bloquean 15 minutos.
- **Enlace para papás**: solo viajan los datos de ese niño; de los demás no van nombres ni líneas. Sí viajan los totales de bateo del equipo por juego (solo sumas), para comparar sus tendencias contra el equipo.
- **Bola por bola** (opcional): en la ventana del turno, los botones Bola, Strike cantado, Strike tirándole, Foul, En juego y Golpe llevan la cuenta (el foul con dos strikes no suma). La cuarta bola, el tercer strike y el golpe ponen solos el resultado (BB, K, KC o BG); *Deshacer lanzamiento* lo quita. Los lanzamientos se guardan en el turno (`pitches`, una letra por lanzamiento), llenan solos los lanzamientos (LZ) de cada pitcher si no se escribieron a mano (también para los avisos y topes de pitcheo y en los juegos oficiales para los dos equipos), y mientras el turno está abierto la cuenta sale en el juego en vivo, el overlay y el portal. `pitchCount` en `js/calc.js`.
- **Tiempo real a escala**: las respuestas públicas (`?tour=` del portal, `?tgame=` del box y el overlay, `?live=` del juego en vivo) salen con `Cache-Control: public, s-maxage` (2 segundos para los juegos, 10 para el portal), así la CDN de Vercel atiende a todos los que ven el mismo juego y la base recibe una consulta cada pocos segundos, no una por persona. Lo privado y los errores siguen con `no-store`. Las páginas solo se actualizan con la pestaña a la vista (o con los avisos activados).
- **Juego en vivo**: el teléfono del coach sube un resumen del juego (máximo 96 KB) unos segundos después de cada cambio en la hoja. Solo viajan nombres cortos y números; no van ids, fechas de nacimiento ni datos de otros juegos. Desactivar el enlace lo borra y el siguiente es distinto.

## Pestaña Admin

- **Resumen**: totales, últimos juegos de toda la liga (con quién los capturó) y pendientes (contraseñas temporales, equipos sin nadie asignado, equipos sin juegos).
- **Equipos**: tarjetas con el estilo de cada equipo. Cada equipo se identifica como **Nombre · Categoría**; no se permiten dos equipos con el mismo nombre y categoría. La ventana de equipo tiene pestañas Datos (incluye modalidad por defecto: Tradicional o Chupón), Identidad, Letras, Colores y Acceso.
- **Inicio de la plataforma**: `boxscoremx.vercel.app` sin equipo abre el inicio de **BoxScore MX** en azul marino, con el logo (home plate con las casillas BOX), los totales y una tarjeta por cada equipo del usuario. Al tocar una tarjeta se abre el equipo con sus colores; el botón **Equipos** del encabezado regresa al inicio. El inicio de sesión siempre usa la marca de la plataforma.
- **Dirección de cada equipo**: cada equipo se abre en `boxscoremx.vercel.app/<dirección>` (por ejemplo `/diablillos` o `/aguilas`). Se arma sola con el nombre (sin acentos; si el nombre se repite en otra categoría, `nombre-categoría`) y el administrador la puede cambiar en Datos. Renombrar el equipo no cambia su dirección, para que los enlaces guardados sigan sirviendo. Si alguien abre la dirección de un equipo al que no tiene acceso, se le avisa y se abre el suyo. La regla de rutas está en `vercel.json`.
- **Usuarios**: buscador y filtros, menú ⋯ (editar, restablecer contraseña, activar/desactivar, eliminar) y asistente de alta en 3 pasos que genera la contraseña temporal y un mensaje listo para WhatsApp.

## Tablas (las crea la API sola)

| Tabla | Contenido |
|---|---|
| `bs_teams` | equipos (nombre, categoría, dirección `slug`, logo) |
| `bs_users` | usuarios (correo, nombre, contraseña cifrada con scrypt, administrador, supervisor, activo) |
| `bs_members` | acceso de cada usuario a cada equipo (`editor` o `viewer`) |
| `bs_roster` | jugadores (`team_id`, `data` jsonb: incluye fecha de nacimiento y metas) |
| `bs_games` | juegos (`team_id`, `data` jsonb con el box score completo) |
| `bs_login_fail` | intentos fallidos de inicio de sesión por correo e IP |
| `bs_shares` | enlaces de solo lectura para papás (se pueden desactivar) |
| `bs_live` | enlace en vivo de cada equipo y el último resumen del juego que se transmite |

## Variables de entorno en Vercel

| Variable | Para qué |
|---|---|
| `DIABLILLOS_DB_URL` | Cadena de conexión de Neon (con pooling). Tiene prioridad sobre `DATABASE_URL`. |
| `EDIT_KEY` | Clave de instalación: solo se pide al crear el primer administrador. |
| `AUTH_SECRET` | **Recomendada**: secreto largo y aleatorio para firmar las sesiones. Si falta, se deriva de la cadena de conexión. |
| `DB_LIMIT_MB` | Opcional: tamaño del plan de la base en MB, para la pantalla Administración → Espacio. Si falta, usa 512 (plan gratis de Neon). |

## Pruebas

```
npm install
npm test
```

- `tests/calc.test.mjs` revisa los cálculos con 9 juegos reales sin nombres (`tests/fixture.json`): wOBA, récord esperado, primer turno de la entrada, MVP, reglas de lanzamientos, jugadas, tendencias, edades y en qué va el juego en vivo (entrada, outs, corredores y quién sigue).
- `tests/api.test.mjs` corre la API contra un Postgres real en memoria (PGlite): versiones y conflicto, sincronización por cambios, enlaces para papás, juego en vivo, límite de intentos, torneos y juegos oficiales, reglas, portal público, firma, candado, bitácora y caché de las páginas públicas.

## Primer uso

1. Abre el sitio: aparece **Configurar administrador**. Escribe tu nombre, correo, contraseña y la `EDIT_KEY`.
2. Los jugadores y juegos que ya existían quedan en un primer equipo.
3. En la pestaña **Admin** crea más equipos y usuarios.

Los archivos `*respaldo*.json` están en `.gitignore` y no se suben a GitHub.
