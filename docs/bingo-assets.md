# Assets y animaciones de Bingo del Atelier

## Dirección artística

Un pequeño salón de bingo de peluches: bordes redondeados, detalles de costura, lazos y estrellas. Rosa y lavanda como base, menta para aciertos y dorado para premios. Mantener los números oscuros sobre marfil para que se lean con facilidad. Integrar los dibujos con el fondo y los controles actuales del Atelier.

Paleta orientativa: rosa `#F1AFD5`, lavanda `#C5AEE6`, menta `#C3E9D5`, dorado `#FFE2A5`, marfil `#FFF5FB` y contornos `#4B2941`.

## Assets

| Elemento | Propuesta | Formato y tamaño base | Uso |
| --- | --- | --- | --- |
| Bombo | Jaula rosa con soporte menta, corazón y pequeñas bolas. Versión ilustrada integrada; el SVG anterior se conserva. | PNG transparente en lámina; región 400 × 420 | Sala y extracción de bolas. |
| Bolas B-I-N-G-O | Cinco variantes de color con reflejo y costura suave. Letras y números como texto dinámico. | PNG transparente en lámina | Animación de extracción; no hacen falta 75 imágenes diferentes. |
| Cartón | Marco de papel marfil con borde cosido y cabecera B-I-N-G-O. Reutilizar el icono actual para los accesos. | PNG de marco adaptable con CSS | Cartón privado, ganador y cartones cercanos. |
| Marcadores | Estrella para centro libre, ficha menta para número salido y borde dorado discontinuo para pendiente. | PNG en lámina y estilos CSS | Mostrar estados sin depender solo del color. La estrella ya existe. |
| Victoria | Lazo con texto «¡Bingo!», estrellas y confeti suave alrededor del avatar real del ganador. | PNG en lámina y animación CSS breve | Presentación del ganador. |
| Cartones cercanos | Pequeño lazo «¡Casi!» o estrella de reconocimiento. Evitar medallas de segundo y tercer puesto porque puede haber empates. | PNG en lámina | Los dos cartones que más se acercaron a completar la figura. |
| Premio | Bolsa de tela con el botón del Atelier; usar el emoji oficial de Botones junto a la cantidad real. | PNG transparente en lámina | Configuración del premio y recibo del ganador. |
| Cami anfitriona | Cami con su chaqueta marrón y camiseta crema, en seis poses que conservan el estilo angular y plano aprobado. | PNG transparente de 1536 × 1024, seis poses | Espera, extracción, presentación y victoria; junto al bombo sin tapar el cartón. |

## Movimiento y accesibilidad

- El bombo gira durante la extracción y la bola aparece con una entrada breve; no mostrar el número real antes de su revelación en el servidor.
- Celebración breve al cantar Bingo, sin bloquear «Siguiente ronda» ni el botón de salida.
- No hacer parpadear los números. Respetar la preferencia de movimiento reducido.
- Conservar letras, números, nombres, importes y estados como texto accesible. Los dibujos son complementarios.
- Los cartones cercanos distinguen con borde continuo los números que salieron y con borde discontinuo los pendientes; acompañarlos con una leyenda.

## Integración publicada

Los nuevos recursos están en `public/atelier/bingo/cami-sprites.png` (1536 × 1024, seis poses en 3 × 2) y `public/atelier/bingo/props-sprites.png` (1774 × 887, ocho grupos de objetos). La bola revelada utiliza una tercera lámina aislada, `public/atelier/bingo/balls-sprites.png` (2172 × 724), para que ningún recorte incluya partes de otra bola. Las tres láminas tienen transparencia real. CSS recorta sus regiones como sprites; no se cargan imágenes separadas por número ni se incrustan los nombres o premios en las ilustraciones.

La extracción alterna las dos poses de manivela de Cami, gira el tambor y mezcla pequeñas bolas. La presentación pasa de sostener la bola a mostrarla al jugador; el número en la mano y en la bola es texto dinámico y solo aparece después de la revelación del servidor. Al cantar Bingo aparecen el lazo, la pose de celebración, la bolsa y una lluvia breve de confeti. Los cartones cercanos reciben el distintivo «¡Casi!».

Las animaciones no añaden espera ni bloquean controles. Se respeta `prefers-reduced-motion`; las poses y los resultados siguen siendo visibles sin movimiento. Las pruebas cubren cancelación de la presentación al cambiar de ronda, reconexión y ausencia de números antes de su revelación.

Los SVG anteriores se conservan para compatibilidad. Las ilustraciones PNG son las exportaciones de producción de los diseños aprobados.


## Centrado del bombo

El eje fijo del tambor se mide sobre el atlas original: centro (220,180), dentro del recorte de máquina (40,15,400,420). El tambor animado usa una ventana circular propia de 240 × 240, centrada en ese punto; las patas, tapa y manivela permanecen fijas. Las órbitas de las bolas pequeñas comparten el mismo centro y el resultado grande no se muestra durante el giro.

Cada color de la bola revelada tiene un recorte cuadrado calculado alrededor del centro real de su disco blanco. El número es una capa de texto independiente centrada en ese punto. `sprites.json` registra los límites y centros medidos para mantener esta correspondencia. Las etiquetas en la mano de Cami se alinean con el disco blanco de cada pose.

Comprobación geométrica opcional con Playwright: `BINGO_TEST_URL=http://127.0.0.1:3007 python tests/bingo-centering-browser.py`. Verifica los 75 números, cinco colores, tres tamaños de pantalla y cuatro ángulos del tambor, además del radio de las órbitas y la etiqueta de Cami. Requiere Playwright para Python y Chromium en `/usr/bin/chromium`. El test inyecta estados de presentación en un navegador local, sin crear partidas ni pagar premios.
