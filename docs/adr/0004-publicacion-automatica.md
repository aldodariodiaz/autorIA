# ADR 0004 — Publicación automática (LinkedIn primero)

Estado: aceptada (2026-12-21)

## Decisión

- Lo aprobado se publica solo a la hora programada si el perfil tiene una **cuenta conectada** (OAuth)
  y la **publicación automática activada explícitamente** en `/conexiones`. Si no, se mantiene el aviso
  manual por Telegram (ADR 0003).
- LinkedIn: perfil personal con "Share on LinkedIn" (`w_member_social`) + OpenID Connect (`sub` → autor
  `urn:li:person:…`). `POST /rest/posts`, texto en *little text format* (reservados escapados, hashtags
  como `{hashtag|\#|tag}`). El token (~60 días) se guarda cifrado con AES-256-GCM
  (`AUTORIA_CLAVE_CIFRADO`); se avisa por Telegram 7 días antes de vencer.
- Estados: `SCHEDULED → PUBLISHING → PUBLISHED`. Rechazo de la red (4xx) ⇒ `REMINDED` (manual, seguro no
  salió). Sin respuesta o 5xx ⇒ `UNKNOWN`: **nunca se reintenta solo**; el usuario verifica en la red y
  marca "Sí salió" (con link) o "No salió: reintentar". Un `PUBLISHING` de más de 10 minutos (worker
  caído) pasa a `UNKNOWN`.
- Antes de publicar se verifica que la aprobación vigente sea la misma (id, versión, hash) que creó la
  publicación; si no, se cancela.
- Instagram queda para después: requiere cuenta profesional y renderizar las placas como imágenes
  públicas.
