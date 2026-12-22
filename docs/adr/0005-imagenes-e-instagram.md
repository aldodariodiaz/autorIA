# ADR 0005 — Imágenes determinísticas y publicación en Instagram

Estado: aceptado (2026-12-21)

## Contexto

Cada contenido lleva una imagen representativa (LinkedIn) o un carrusel (Instagram). La imagen tiene que respetar la identidad de Didatic, poder revisarse antes de aprobar y no cambiar entre la aprobación y la publicación.

## Decisión

- La IA no genera píxeles: propone una **especificación** (`imagen`: frase, flujo o comparación; `placas` del carrusel) que forma parte del borrador, del hash y de la aprobación. `@autoria/media` la dibuja con satori + resvg en la paleta Didatic, fondo Pino, sin logo.
- LinkedIn: el worker sube el PNG con la Images API antes de crear el post; si la subida falla no se creó nada (error no ambiguo).
- Instagram ("Instagram API with unified login": Facebook Login for Business con una configuración, sin Página de Facebook; Meta ya no ofrece "Instagram Login" para apps nuevas): Meta descarga las imágenes por URL. AutorIA las sirve en JPEG en `/api/publico/media/...`, fuera de Cloudflare Access, autorizadas por una firma HMAC (clave derivada de `AUTORIA_CLAVE_CIFRADO`) con vencimiento de 2 h. Antes de publicar, el worker comprueba que la URL sea pública.
- Contenedores de Instagram: hasta `media_publish` toda falla es no ambigua; `media_publish` sin respuesta o con 5xx queda UNKNOWN y no se reintenta.
- El token de Instagram es de usuario del sistema de la empresa y no vence; el de LinkedIn (60 días) requiere reconectar.

## Consecuencias

- Cambiar el diseño (versión de render) cambia el dibujo de contenidos ya aprobados, no su texto ni su estructura. Se acepta: la aprobación cubre el contenido, no los píxeles.
- El bypass de `/api/publico` expone solo piezas con firma válida y vigente.
