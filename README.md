# Juegos del Atelier · Cloudflare Workers

Karaoke y Tops se sirven en un Worker. Cada sala tiene un Durable Object con estado aislado, almacenamiento SQLite y WebSockets con hibernación. Los micrófonos se conectan entre navegadores mediante WebRTC.

## Desplegar desde GitHub

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Feliacya/karaoke-del-atelier)

En Cloudflare, selecciona la rama `main`, la raíz del repositorio y `npx wrangler deploy` como comando de despliegue. El Worker se llama `karaoke-del-atelier`. La configuración declara el Durable Object y su migración. En **Workers & Pages → karaoke-del-atelier**, abre la URL del Worker para crear una sala.

## Probar y desplegar desde la terminal

```sh
npm ci
npx wrangler dev
```

Para publicar en tu cuenta de Cloudflare:

```sh
npx wrangler login
npx wrangler deploy
```

Abre la URL HTTPS que devuelve Wrangler. Prueba con dos navegadores o dispositivos y acepta el permiso del micrófono. Para redes que requieren retransmisión WebRTC, configura `TURN_URL`, `TURN_USERNAME` y `TURN_CREDENTIAL` como secretos del Worker. Usa un servicio TURN con credenciales y cuotas dedicadas. El navegador recibe las credenciales TURN para conectarse.

## Presentación de Tops

Cada enlace válido muestra una miniatura privada al preparar la lista. Al iniciar la presentación se reproducen automáticamente todas las elecciones de un puesto, en orden de entrada, y luego se continúa con el puesto siguiente hasta llegar al número uno. Los participantes comparten el reloj de reproducción. Si el navegador bloquea el sonido automático, pulsa **Activar sonido**.

YouTube decide qué videos se pueden reproducir insertados. Si el reproductor del anfitrión devuelve un error, el escenario muestra **Abrir en YouTube** y continúa después de unos segundos. El anfitrión también puede avanzar manualmente. Con la opción de 30 segundos, la sala elige un fragmento aleatorio que todos ven sincronizado. Los videos de 30 segundos o menos se muestran completos.

## Reconexión

Si recargas, cierras la pestaña o pierdes la conexión, puedes volver desde el enlace de sala o desde **Volver a la última sala**, en el mismo navegador. Con la misma cuenta de Discord también puedes abrir el enlace desde otro dispositivo o pulsar **Volver** en las salas públicas, incluso si la partida está en curso o llena. En otro dispositivo se mantiene la contraseña de las salas protegidas. Solo una conexión controla tu plaza y la anterior vuelve al listado. El servidor reserva tu entrada durante dos minutos. La sesión recupera tu lista confirmada y la presentación en curso. El micrófono vuelve silenciado tras una desconexión y puedes activarlo cuando regreses.

## Chat de sala

Karaoke y Rankear comparten el chat. Cada sala guarda hasta 50 mensajes y los recupera al reconectar. Los mensajes desaparecen al cerrar la sala. El servidor atribuye cada mensaje al participante de la sesión usando su identificador de sala y su apodo. Cuando se integre Discord, la identidad y el nombre visible se resolverán al entrar a la sala a partir de la sesión autenticada.

## Portal y acceso con Discord

La portada vive en `/`, el perfil en `/perfil` y las salas en `/juegos`. Los enlaces anteriores con `/?sala=...` redirigen a Juegos.

Para desplegar bajo `atelierdepeluches.com`, conecta el dominio al Worker en **Settings → Domains & Routes → Add → Custom Domain**. En el Portal de Desarrolladores de Discord registra esta URL de retorno en **OAuth2 → Redirects**:

```text
https://atelierdepeluches.com/auth/discord/callback
```

Configura estas variables en el Worker. Usa secretos de Cloudflare para el secreto de OAuth, el token del bot y la clave de sesión. Mantén esos valores fuera del repositorio.

| Variable | Valor |
| --- | --- |
| `ATELIER_ORIGIN` | `https://atelierdepeluches.com`, sin barra final |
| `DISCORD_CLIENT_ID` | ID de la aplicación OAuth de Discord |
| `DISCORD_CLIENT_SECRET` | Client Secret de la sección OAuth2. Es distinto del ID de la aplicación y del token del bot |
| `DISCORD_BOT_TOKEN` | Token de un bot presente en El Atelier. Para esta etapa solo consulta miembros y roles |
| `DISCORD_GUILD_ID` | ID del servidor de El Atelier |
| `ATELIER_SESSION_SECRET` | Clave aleatoria de al menos 32 caracteres, por ejemplo generada con `openssl rand -hex 32` |
| `DISCORD_BOOSTER_ROLE_ID` | Opcional. ID del rol Booster que usa Cami |

Cuando se configura Discord, el Worker exige una cuenta del servidor para crear o entrar a una sala. Los mensajes del chat usan la identidad validada en la conexión. El portal muestra los roles actuales del miembro. La edición de roles, los datos de perfil y las preferencias de Cami requieren la integración de escritura con el bot.

## Conectar el portal con Cami

La web consulta los mismos perfiles, estadísticas, saldo y catálogo que Discord. Cami aloja una API opcional en Railway y el Worker la consulta desde el servidor.

1. Despliega [la rama `atelier-web-portal` de Cami](https://github.com/Feliacya/misuzu/tree/atelier-web-portal), que incluye `portal_api.py`. En Railway, define `ATELIER_WEB_TOKEN` con un secreto aleatorio de al menos 32 caracteres ASCII y habilita un dominio HTTPS para el servicio. Railway asigna `PORT`.
2. En las variables del Worker, añade `CAMI_API_ORIGIN` con el origen HTTPS del servicio de Cami, sin ruta. Guarda el mismo `ATELIER_WEB_TOKEN` como secreto del Worker.
3. Si quieres mostrar las categorías de `/tops` que requieren un canal restringido, configura `ATELIER_WEB_RANKING_CHANNEL_ID` en Railway con un canal que ya cumpla las reglas de Cami. El bot verifica que el miembro tenga acceso antes de mostrar esas categorías. No aparecen en perfiles públicos.

Los perfiles públicos se pueden abrir por su enlace directo. Incluyen el nombre de Discord, el avatar, la descripción de `/descripcion`, la imagen de `/gifprofile` y solo las estadísticas que el propietario marca para publicar. Desde **Ajustes** se puede cambiar la descripción, subir una imagen, indicar una URL o quitar la imagen. Los formularios Booster reutilizan los permisos y los roles de `/booster`. La tienda web muestra los artículos activos y sus precios. Las compras se completan desde Discord.

### Karaoke · voz y sincronización

Las salas de karaoke libre y por puntos admiten hasta 20 personas. Cada participante puede ajustar lo que escucha de cada voz en **En la sala**, desde silencio hasta 300 %. Los ajustes son locales y se conservan al recuperar una conexión mientras la página siga abierta. El volumen de la canción sigue bajo el control del anfitrión.

En **Configurar y probar mi voz**, pulsa **Probar en privado** para conceder permiso y ver los dispositivos que expone tu navegador. Elige la entrada, ajusta la ganancia de envío y mueve el tono entre −6 y +6 semitonos. Con auriculares, marca **Escucharme** para comprobar el resultado. Solo **Activar micrófono** transmite a los demás. El navegador recuerda la entrada y el volumen. El volumen inicial es 200 % si no hay una preferencia guardada.

Cada navegador negocia hasta 19 conexiones WebRTC. Las conexiones interrumpidas reintentan la negociación con espera progresiva. Para redes restrictivas comprueba que el Worker tenga TURN operativo y con capacidad suficiente. Los relojes ajustan la posición del vídeo tras retrasos y pausas de carga. El audio en directo conserva la latencia de transporte de cada red.

Ejecuta `node --test tests/karaoke.test.mjs` con Node 24 para comprobar capacidad, desfases de reloj y correcciones. Para validar el audio en producción, usa dos redes distintas, prueba una con retransmisión TURN, cambia de dispositivo durante la prueba privada y verifica que no se transmite hasta activar el micrófono. Repite con 20 participantes y comprueba la recuperación al cambiar de red, el silencio por turnos del concurso y la posición del vídeo después de una pausa de carga.

En **Configurar y probar mi voz**, ajusta la **Sensibilidad del micrófono** mientras te escuchas con auriculares. Al 100 % el filtro está desactivado. Baja el valor si se oye ruido entre frases o súbelo si pierdes las notas suaves. La sensibilidad se aplica antes del volumen de envío y se guarda en este navegador. El filtro requiere AudioWorklet.

### Ajustes para cantar

En **Configurar y probar mi voz**, usa auriculares y prueba con **Suprimir ruido** y **Cancelar eco** apagados para conservar notas suaves. Con altavoces conviene cancelar el eco. La supresión del navegador puede reducir el ruido del teclado, pero también afectar a la voz. Cambiar esos interruptores reinicia brevemente la captura. Su disponibilidad depende del navegador y el dispositivo.

- **Mantener abierto entre frases** ajusta cuánto tarda en cerrarse el filtro de sensibilidad tras bajar la voz. Empieza en 300 ms. Al 100 % de sensibilidad la entrada permanece abierta y este ajuste se deshabilita.
- **Retardo del micrófono** añade entre 0 y 1000 ms al envío y se oye durante la prueba privada. En directo la escucha local permanece sin ese retardo. Para una voz que llega tarde, deja el control en 0 ms. El retardo añadido no compensa la latencia de red.

### Modos de voz

En **Configurar y probar mi voz**, selecciona **Normal** para quitar los efectos o **Canto** para realzar la claridad manteniendo la afinación. **Ardilla** sube una octava, **Grave** baja cinco semitonos y **Agudo** sube cuatro. Mover el control de tono activa **Manual** y guarda el ajuste entre −12 y +12 semitonos. Cada carga de la página empieza en Normal. Los modos funcionan durante la prueba privada y en directo sin reiniciar el micrófono ni cambiar la canción.

## Videos subidos en Karaoke

En la sala, usa **O sube un video** para compartir MP4 o WebM de hasta 50 MB (máximo 100 MB almacenados por sala). MP4 con H.264 y AAC ofrece mayor compatibilidad entre navegadores. El archivo entra en la cola libre o se convierte en tu propuesta durante la selección del concurso. Solo pueden subirlo y reproducirlo los participantes de esa sala.

El reproductor nativo usa el reloj compartido: reproducción, pausa, saltos y entrada tardía mantienen la posición de la sala; los permisos de control siguen siendo del anfitrión. Si el navegador bloquea el sonido automático, pulsa **Activar video**. Los archivos se guardan temporalmente en fragmentos en el almacenamiento ya existente del Durable Object, sin servicios adicionales; los videos libres se liberan al salir de la cola y todos los archivos se eliminan al cerrar o expirar la sala.

Verificación: `node --test tests/*.test.mjs`.

### Recuperación de voces

La sala reconstruye las conexiones WebRTC fallidas y descarta señales de conexiones anteriores. Tras tres intentos automáticos ofrece **Reconectar voces**; al recuperar la conexión de red también vuelve a intentarlo. Los mensajes que llegan antes del estado de la sala se conservan brevemente para completar la negociación. Se usan STUN de Google y Cloudflare; STUN no sustituye a TURN en redes que bloquean el audio directo. Para esas redes deben configurarse `TURN_URL`, `TURN_USERNAME` y `TURN_CREDENTIAL` con un servicio autorizado, incluyendo transporte TCP/TLS cuando esté disponible.

### Controles compartidos de Karaoke

El anfitrión puede activar **Permitir a todos cambiar el volumen y saltar videos** al crear la sala o desde **Ajustes de la sala** dentro del Karaoke. Empieza desactivado y se conserva durante reconexiones. El ajuste permite cambiar el volumen común y saltar el video actual, también durante una actuación del concurso; reproducción, pausa y posición siguen reservadas al anfitrión.

La prueba `tests/karaoke-runtime.test.mjs` comprueba la subida, las lecturas HTTP Range y los permisos con dos conexiones WebSocket contra el runtime real de Cloudflare. Con `wrangler dev --local --port 3000` en marcha, ejecútala con `KARAOKE_TEST_URL=http://127.0.0.1:3000 node --test --test-force-exit tests/karaoke-runtime.test.mjs`. Sin esa variable, la suite normal omite esta prueba de integración.

### Audio entre redes distintas y títulos

Cuando hay TURN configurado, una reconstrucción de voz usa retransmisión (`iceTransportPolicy: relay`) para recuperar pares que no se conectan directamente. Sin TURN se mantiene la política normal y no se presenta esa recuperación como disponible. Cada emisor limita la codificación a 48 kb/s cuando el navegador admite esa opción. Los mensajes muestran cuántas conexiones están establecidas. Esto no sustituye la configuración de TURN ni un SFU para salas grandes; la estabilidad entre VPN y redes restrictivas debe verificarse con participantes reales después de habilitar el servicio.

Debajo del escenario se muestra el título de YouTube, obtenido del reproductor solo cuando corresponde al video actual, o el nombre del archivo subido.

### Cloudflare Realtime TURN

Guarda `TURN_KEY_ID` y `TURN_KEY_API_TOKEN` como secretos del Worker (Realtime → TURN Server). Son la ID y el secreto de la clave TURN, no un token general de Cloudflare. Cami no necesita estos secretos: los usa el Worker de la web.

Tras entrar en Karaoke, el Worker genera credenciales temporales por participante mediante `credentials/generate-ice-servers`. La clave principal nunca se envía al navegador. La sala abre sin bloquearse durante la consulta; cuando llegan las credenciales actualiza las conexiones y recupera los pares fallidos usando relay. Las credenciales duran seis horas y se renuevan automáticamente durante la sesión. Las solicitudes están limitadas a miembros conectados y no hay un endpoint público que entregue credenciales. El modo anterior con `TURN_URL`, `TURN_USERNAME` y `TURN_CREDENTIAL` sigue funcionando.

`GET /api/juegos/audio-config` devuelve únicamente si están presentes los secretos necesarios y el proveedor configurado. Este diagnóstico no demuestra que las claves sean válidas ni que una VPN permita el tráfico. Verifica conexiones reales entre redes después del despliegue; el navegador mostrará un aviso si el proveedor rechaza las claves.

## Bingo de 75 bolas

Solo los **Plushmakers** pueden crear una partida; Cami comprueba el rol al crear la sala. Cualquier miembro del servidor puede unirse. El anfitrión conserva el control si se desconecta temporalmente.

Selecciona **Bingo** en Juegos (`/juegos?modo=bingo`). Admite de 2 a 20 participantes, incluido el anfitrión, con un cartón privado distinto de 5×5 por persona: B 1–15, I 16–30, N 31–45, G 46–60, O 61–75, centro libre.

Antes de empezar, el anfitrión configura de 1 a 20 rondas y un premio de 0 a 1.000.000 Botones **por ronda** (0 significa sin premio). La configuración se fija al comenzar la primera ronda. Antes de cada ronda el anfitrión elige la modalidad: **Bingo clásico**, que acepta cualquiera de las cinco filas, cinco columnas o dos diagonales (con centro libre), o **Figura personalizada**, donde dibuja y guarda las casillas requeridas. La modalidad queda fijada al empezar esa ronda y se puede cambiar antes de la siguiente. Hay figuras iniciales de fila, columna, X, cuatro esquinas y cartón lleno. **Repartir cartones y empezar** fija la figura y los participantes de la ronda. El anfitrión pulsa **Sacar una bola**; cada extracción tarda 1,8 segundos, se resuelve en el servidor y nunca repite números. El tablero muestra todas las bolas que han salido y destaca la última.

Cada jugador marca manualmente su cartón; solo se aceptan números extraídos. El servidor envía cartón, marcas y elegibilidad únicamente al socket de su propietario. En modo clásico los bordes orientan hacia la línea con menos números pendientes, pero cualquier línea válida permite ganar. Se comprueban tanto los números extraídos como las marcas manuales; la pantalla final señala la línea realmente completada y cada cartón cercano muestra su propia mejor línea. **Cantar BINGO** aparece cuando se completa la figura. El primer canto válido recibido por el servidor gana y detiene la ronda. Al ganar, todos ven una presentación con el avatar del ganador, su cartón y la figura completada; el tablero superior destaca los 24 números de ese cartón. Debajo se revelan hasta dos cartones cercanos, ordenados por los números de la figura que aún no habían salido al cantarse Bingo; los empates se indican y solo se muestran dos. Si todos sus números ya habían salido, se indica aunque su propietario todavía no hubiera marcado o cantado. Los demás cartones permanecen privados. El anfitrión pulsa **Siguiente ronda** para elegir otra figura y repartir cartones nuevos. Al llegar al límite configurado termina la partida.

El premio se abona únicamente al ganador, sin multiplicador Boost ni pago por participación. Cada ronda tiene un recibo independiente e idempotente; los reintentos no duplican el abono y siguen pendientes aunque avance la ronda o se cierre la sala. Cami debe incluir `bingo_portal.py` y registrar sus rutas mediante `portal_api.py`. No hay apuestas ni descuentos a los participantes.

La sala conserva cartones, marcas, extracciones y figura tras hibernaciones y reconexiones. Las nuevas personas pueden entrar durante una ronda en curso y reciben un cartón distinto sin reiniciar las bolas ni el resto de los cartones. Pueden marcar números ya extraídos; las casillas pendientes de su figura o línea más cercana se destacan en amarillo. Quien vuelve con su cuenta conserva el cartón y las marcas, incluso si expiró la reserva de conexión; los participantes pueden recuperar su asiento con su sesión. Quienes estaban desconectados al repartir reciben un cartón al volver durante la ronda. Se aplican los permisos, contraseñas y plazos de reconexión habituales.

Pruebas: `node --test tests/*.test.mjs`. La prueba `tests/bingo-runtime.test.mjs` verifica que un invitado no puede crear Bingo en `wrangler dev` (`BINGO_TEST_URL=http://127.0.0.1:3003`). La prueba completa de WebSocket requiere `BINGO_AUTH_TEST_URL`, un entorno de pruebas con identidades de Discord autenticadas y un anfitrión Plushmaker; no existe una excepción de permisos para modo invitado. Las pruebas unitarias cubren rondas, ganador, privacidad, permisos y reintentos de premios.

Assets y animaciones de Bingo: [docs/bingo-assets.md](docs/bingo-assets.md).

### Seguridad de las sesiones

La migración v3 de Wrangler crea el Durable Object `SessionRevocation`. Debe desplegarse con el binding `SESSION_REVOCATIONS`. La cookie de Discord dura ocho horas. Cada consulta autenticada comprueba la revocación, incluso si la pertenencia al servidor está en caché. El cierre de sesión invalida solo el inicio de sesión actual. Los registros de revocación se eliminan al caducar la cookie. Si Cloudflare no puede confirmar el cierre, la aplicación devuelve un error para que se reintente.

Las conexiones de juegos comprueban el vencimiento en cada mensaje y la revocación en el primer mensaje tras 60 segundos desde la comprobación anterior. Las conexiones antiguas sin estos datos deben volver a entrar. Los datos de recuperación se guardan en sessionStorage por pestaña durante un máximo de ocho horas. En la primera visita a Juegos se conserva la última sala del almacenamiento anterior durante cinco minutos para permitir la transición. La cuenta de Discord sigue permitiendo volver desde otro dispositivo. Los invitados deben conservar su pestaña.

Las cabeceras de las páginas estáticas se definen en public/_headers. Thinkie se incrusta desde el mismo origen. Karaoke permite el micrófono del propio sitio y el reproductor de YouTube. Antes de integrar proveedores nuevos revisa las directivas de contenido correspondientes.

## Límites de uso

Los contadores de Cloudflare de `wrangler.jsonc` son aproximados y locales a cada punto de presencia. No constituyen un techo global de gasto. Mantén los identificadores de espacio de nombres separados de otros límites de la cuenta. Los controles por cuenta usan la identidad verificada de Discord. Los invitados comparten cupo por IP.

| Operación | Cupo inicial |
| --- | --- |
| Solicitudes por IP, separadas por lectura, escritura, vídeo, acceso y conexión | 240 cada 10 segundos por grupo |
| Intentos de crear sala | 5 por minuto |
| Entradas y reconexiones | 60 por minuto |
| Consultas a Cami desde la web | 180 por minuto |
| Cambios a través de Cami | 30 por minuto |
| Subidas de vídeo o imagen | 30 por minuto por tipo |
| Emisiones nuevas de credenciales temporales TURN | 8 por minuto por cuenta o 60 por IP para invitados |

El Worker responde con HTTP 429 y `Retry-After` al superar los límites de solicitudes. Un navegador puede ocultar el estado del intento de abrir un WebSocket. Los reintentos de conexión se espacian progresivamente. TURN reutiliza credenciales vigentes y agrupa peticiones simultáneas. El límite de emisión no controla el tráfico de audio ya autorizado ni las credenciales estáticas.

Cada participante puede enviar hasta 8 mensajes de chat en 15 segundos con al menos 900 ms entre mensajes. Se admiten 24 acciones cada 2 segundos por conexión activa. Señalización, trazos, reloj, chat y renovación de voz están fuera de ese último contador y siguen sujetos al máximo general de 300 mensajes cada 10 segundos.

## Archivos de la web

La portada admite PNG, JPEG, GIF y WebP de hasta 1 MiB por imagen. Tops admite PNG, JPEG y GIF de hasta 1,5 MiB por puesto, con un máximo de 20 puestos. Se revisan el formato, las dimensiones (16 megapíxeles como máximo) y los límites de animación (300 cuadros y 80 megapíxeles acumulados). En Tops se eliminan las imágenes no elegidas al empezar y las no reveladas cuando se retira el asiento. Los enlaces externos se mantienen separados de las subidas.

En Karaoke se reservan hasta 50 MiB por participante y 100 MiB por sala. La reproducción actual y la cola cuentan para el cupo. Solo se permite una subida simultánea por participante. Las reservas pendientes caducan a los 15 minutos. Los archivos terminados se liberan cuando ya no están en uso o al cerrar la sala.

El Worker comprueba estructuras de archivo y cabeceras. No transcodifica los vídeos ni garantiza que el dispositivo admita su códec. El servicio de Misuzu decodifica las imágenes nuevas que recibe para perfiles, avatares y galerías. Estos controles no modifican archivos anteriores.
