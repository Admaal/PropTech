# Sistema de diseño

La web usa el tema Wayfind de Hallmark: papel gris frío, tinta negra azulada, una sola letra
(Chivo Mono) y bordes rectos de 2 px. Los valores viven en `apps/web/src/app/tokens.css`; las
clases compartidas, en `globals.css`; los ajustes base del navegador, en `base.css`.

## Color

| Token | Uso |
|-------|-----|
| `paper`, `paper-2`, `paper-3` | Fondo de página, estados hover y superficies de campos |
| `ink`, `muted` | Texto principal y secundario |
| `edge`, `rule` | Bordes de 2 px y separadores de 1 px |
| `accent` | Acción principal y posición en el mapa |
| `accent-2` (ámbar) | Solo el alquiler y la sección activa, siempre sobre `.board` |
| `success`, `warning`, `error` | Nivel de riesgo y avisos, siempre junto a un texto |
| `map-*` | Marcadores del mapa; no cambian en modo oscuro porque el mapa tampoco |

Los tramos de precio se distinguen por claridad (blanco, gris y tinta), no por color, para no
confundirlos con el riesgo.

## Piezas

- `.board`: tablero de tinta. Redefine los tokens en su interior, así que las utilidades
  (`text-muted`, `border-edge`) se adaptan solas. Cabecera, listado de inmuebles y precio.
- `.btn`, `.field`, `.notice`: botones, campos y avisos. En React se usan por las constantes de
  `lib/ui-styles.ts`.
- `.sheet`: tabla que en móvil se apila; cada celda necesita `data-label`.
- `RiskTag`: cuadrado de color más texto para el riesgo.
- `.wrap`: ancho máximo de 1440 px. No uses `container` de Tailwind: cambia ese límite.

## Reglas

- Sin radios, sombras, degradados ni etiquetas en mayúsculas espaciadas.
- Sin cajas dentro de cajas: separa con espacio o con una línea.
- El movimiento se limita a indicadores de carga y respeta `prefers-reduced-motion`.
- Las capturas de la portada (`apps/web/src/assets/`) son de la app real. Si cambia el panel,
  hay que volver a hacerlas. Se importan desde `src` porque la imagen Docker no copia `public/`.
