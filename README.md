# Karaoke del Atelier · Cloudflare Workers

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

YouTube debe permitir que el video se reproduzca insertado. La sincronización de video es aproximada. El modo Tops conserva la privacidad de las listas hasta revelar cada puesto.
