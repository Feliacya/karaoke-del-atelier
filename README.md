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

Si recargas, cierras la pestaña o pierdes la conexión, puedes volver desde el enlace de sala o desde **Volver a la última sala**, en el mismo navegador. El servidor reserva tu entrada durante dos minutos. La sesión recupera tu lista confirmada y la presentación en curso. El micrófono vuelve silenciado tras una desconexión y puedes activarlo cuando regreses.

## Chat de sala

Karaoke y Rankear comparten el chat. Cada sala guarda hasta 50 mensajes y los recupera al reconectar. Los mensajes desaparecen al cerrar la sala. El servidor atribuye cada mensaje al participante de la sesión usando su identificador de sala y su apodo. Cuando se integre Discord, la identidad y el nombre visible se resolverán al entrar a la sala a partir de la sesión autenticada.

## Portal y acceso con Discord

La portada vive en `/`, el perfil en `/perfil` y las salas en `/juegos`. Los enlaces anteriores con `/?sala=...` redirigen a Juegos.

Para desplegar bajo `atelier.lycantopia.com`, conecta el dominio al Worker en **Settings → Domains & Routes → Add → Custom Domain**. En el Portal de Desarrolladores de Discord registra esta URL de retorno en **OAuth2 → Redirects**:

```text
https://atelier.lycantopia.com/auth/discord/callback
```

Configura estas variables en el Worker. Usa secretos de Cloudflare para el secreto de OAuth, el token del bot y la clave de sesión. Mantén esos valores fuera del repositorio.

| Variable | Valor |
| --- | --- |
| `ATELIER_ORIGIN` | `https://atelier.lycantopia.com`, sin barra final |
| `DISCORD_CLIENT_ID` | ID de la aplicación OAuth de Discord |
| `DISCORD_CLIENT_SECRET` | Client Secret de la sección OAuth2. Es distinto del ID de la aplicación y del token del bot |
| `DISCORD_BOT_TOKEN` | Token de un bot presente en El Atelier. Para esta etapa solo consulta miembros y roles |
| `DISCORD_GUILD_ID` | ID del servidor de El Atelier |
| `ATELIER_SESSION_SECRET` | Clave aleatoria de al menos 32 caracteres, por ejemplo generada con `openssl rand -hex 32` |
| `DISCORD_BOOSTER_ROLE_ID` | Opcional. ID del rol Booster que usa Cami |

Cuando se configura Discord, el Worker exige una cuenta del servidor para crear o entrar a una sala. Los mensajes del chat usan la identidad validada en la conexión. El portal muestra los roles actuales del miembro. La edición de roles, los datos de perfil y las preferencias de Cami requieren la integración de escritura con el bot.
