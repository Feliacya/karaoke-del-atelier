# Propuesta visual para Bingo del Atelier

## Dirección artística

Un pequeño salón de bingo de peluches: bordes redondeados, detalles de costura, lazos y estrellas. Rosa y lavanda como base, menta para aciertos y dorado para premios. Mantener los números oscuros sobre marfil para que se lean con facilidad. Integrar los dibujos con el fondo y los controles actuales del Atelier.

Paleta orientativa: rosa `#F1AFD5`, lavanda `#C5AEE6`, menta `#C3E9D5`, dorado `#FFE2A5`, marfil `#FFF5FB` y contornos `#4B2941`.

## Assets

| Elemento | Propuesta | Formato y tamaño base | Uso |
| --- | --- | --- | --- |
| Bombo | Jaula rosa con soporte menta, corazón y pequeñas bolas. Mejorar el SVG ya existente. | SVG transparente, 360 × 280 | Sala y extracción de bolas. |
| Bolas B-I-N-G-O | Cinco variantes de color con reflejo y costura suave. Letras y números como texto dinámico. | SVG transparente, 128 × 128 | Animación de extracción; no hacen falta 75 imágenes diferentes. |
| Cartón | Marco de papel marfil con borde cosido y cabecera B-I-N-G-O. Reutilizar el icono actual para los accesos. | SVG de marco adaptable; icono 80 × 80 | Cartón privado, ganador y cartones cercanos. |
| Marcadores | Estrella para centro libre, ficha menta para número salido y borde dorado discontinuo para pendiente. | SVG, 40 × 40 y estilos CSS | Mostrar estados sin depender solo del color. La estrella ya existe. |
| Victoria | Lazo con texto «¡Bingo!», estrellas y confeti suave alrededor del avatar real del ganador. | SVG, 640 × 220; animación CSS de 0,8–1,2 s | Presentación del ganador. |
| Cartones cercanos | Pequeño lazo «¡Casi!» o estrella de reconocimiento. Evitar medallas de segundo y tercer puesto porque puede haber empates. | SVG, 160 × 64 | Los dos cartones que más se acercaron a completar la figura. |
| Premio | Bolsa de tela con el botón del Atelier; usar el emoji oficial de Botones junto a la cantidad real. | SVG transparente, 128 × 128 | Configuración del premio y recibo del ganador. |
| Cami anfitriona | Cami con un cartón y una bola en la mano, conservando su estilo de dibujo habitual. | Original transparente de 1024 × 1024; exportación WebP | Portada o sala de espera; no tapar el tablero durante la partida. |

## Movimiento y accesibilidad

- El bombo gira durante la extracción y la bola aparece con una entrada breve; no mostrar el número real antes de su revelación en el servidor.
- Celebración breve al cantar Bingo, sin bloquear «Siguiente ronda» ni el botón de salida.
- No hacer parpadear los números. Respetar la preferencia de movimiento reducido.
- Conservar letras, números, nombres, importes y estados como texto accesible. Los dibujos son complementarios.
- Los cartones cercanos distinguen con borde continuo los números que salieron y con borde discontinuo los pendientes; acompañarlos con una leyenda.

Esta es la propuesta para el siguiente trabajo gráfico. Los SVG actuales de bombo, cartón y estrella siguen disponibles; las ilustraciones nuevas de esta lista todavía no se han producido.
