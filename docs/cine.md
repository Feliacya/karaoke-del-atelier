# Cine del Atelier · Piloto

Una función compartida para todos los miembros del Atelier. Los vídeos se reproducen en cada cliente. El canal de voz sigue a cargo de Discord. La Activity se abre desde el lanzador de aplicaciones de Discord y requiere pulsar «Unirse». El piloto no inicia Go Live ni abre el reproductor automáticamente al entrar en el canal.

## Preparación

1. En Cloudflare habilita R2 y prepara el bucket privado `atelier-cine-privado` con el enlace `FILMS`. Comprueba costes de almacenamiento y operaciones. No habilites r2.dev ni un dominio público. Mantén una regla para abortar multipart incompletos después de dos días. La cabina también descarta una subida pendiente a las 24 horas.
2. El Worker usa la configuración existente de Discord, sesión y Cami. `DISCORD_CLIENT_ID` y `DISCORD_CLIENT_SECRET` deben corresponder a la aplicación que aloja la Activity. `DISCORD_GUILD_ID` sigue apuntando al Atelier, incluso durante una prueba en otro servidor. No cambies el callback de acceso al portal. Los participantes de la prueba también deben pertenecer al Atelier.
3. Instala con `npm ci`. Wrangler ejecuta `npm run build:cine` para empaquetar el SDK, luego registra CinemaRoom en la migración v4. Prueba sin publicar con `npx wrangler deploy --dry-run` y `node --test tests/*.test.mjs`. Para desarrollo usa `npm run dev` con credenciales de prueba. El modo invitado no autoriza el cine.
4. Tras desplegar, activa Activities en la aplicación de Cami en el Developer Portal. En URL Mappings configura el prefijo `/` con destino `atelierdepeluches.com/cine-activity` sin protocolo. El reproductor y las rutas de sesión y vídeo de la Activity deben pasar por ese prefijo. Habilita las plataformas que se vayan a probar y el punto de entrada de la actividad. La autorización OAuth solicita solo `identify`. El inicio de sesión de la Activity usa una cookie aislada de 4 horas. Para renovarla vuelve a abrir la actividad.
5. Mientras la app siga sin verificar, prueba con desarrolladores o testers autorizados en un servidor privado de menos de 25 miembros. Usa contenido con permiso de reproducción. Todos los miembros del Atelier con sesión web pueden ver la misma función en `/cine`, independientemente del canal de voz.

## Prueba de aceptación

- En Herramientas Plushmaker abre la cabina. Selecciona un vídeo y pulsa Subir. La biblioteca conserva hasta 100 archivos de hasta 16 GiB cada uno. El navegador debe poder leer la duración, como máximo 12 horas. Se admiten MP4 y WebM. Para móvil se recomienda MP4 H.264/AAC con faststart. No hay transcodificación.
- Se sube un archivo a la vez en partes de 16 MiB. Mantén abierta la pestaña hasta terminar. Se reintentan partes, pero tras cerrar la pestaña hay que cancelar la subida anterior y reiniciar.
- Añade dos vídeos y pulsa Reproducir. Abre la actividad en dos cuentas con unos segundos de diferencia. Comprueba la entrada tardía, el audio local y el ajuste del volumen sin afectar al resto. Si Discord bloquea el autoplay, pulsa Entrar a la función.
- Prueba pausa, cambio de posición, cambio de orden, salto, retirada y avance automático. El cliente consulta el reloj cada dos segundos. Puede haber una demora adicional con conexiones lentas. Comprueba los saltos cerca del final de una película grande a través del proxy real de Discord.
- Cierra la cabina y comprueba que la sesión continúa. Terminar función vacía la cola y conserva los archivos. Para borrar un archivo, retíralo de la cola y confirma Eliminar en la biblioteca.
- Revisa que un miembro corriente no vea los controles, que la Activity no permita cambios y que un usuario sin sesión no pueda obtener el vídeo. El acceso privado no impide que un espectador guarde el contenido recibido.

## Menú de actividades

Conserva el mapeo raíz anterior. El SDK permanece en el menú mientras se abre el cine o una partida en un marco del mismo origen. El botón «Actividades» cierra ese marco y desconecta al jugador. La función de cine sigue siendo única para el Atelier. Las partidas comparten el directorio y los identificadores de la web, sin crear otra sala por canal de voz.

- Prueba Bingo con una cuenta Plushmaker y otra sin permisos de creación. Comprueba también Thinkie, Unicarta, Dibujar (incluido teléfono) y Rankear con una imagen. Verifica en Discord si el cliente admite vídeos externos de YouTube.
- Crea una sala privada en la web, pega el enlace en el menú de Cami y comprueba la vuelta desde otro dispositivo. Prueba también la invitación en sentido inverso.
- Karaoke permanece en la web. Roblox usa el diálogo de enlace externo de Discord. La cabina de cine sigue en la página de Plushmaker.
- El límite de participantes de la Activity en el portal de Discord es independiente de la capacidad de cada sala.
