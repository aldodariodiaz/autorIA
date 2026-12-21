# ADR 0003 — Calendario y publicación manual asistida

Estado: aceptada (2026-12-21)

## Contexto

Los contenidos aprobados no tenían fecha. El documento maestro pide que la aprobación quede ligada
a versión, cuenta, canal **y ventana temporal**, y que cambiar la ventana invalide la aprobación.
Todavía no publicamos por API (LinkedIn/Instagram): v0 es publicación manual asistida.

## Decisión

- **La aprobación lleva la fecha.** `approvals.programada_para` es la ventana autorizada. Aprobar con
  fecha crea una fila en `publications` (una activa por contenido, índice único parcial).
- **Reprogramar = reaprobar** la misma versión con otra fecha (acción humana explícita); la
  publicación anterior se cancela. Editar o rechazar cancela la publicación activa.
- **Huecos por perfil**: `editorial_profiles.horarios` (día de semana + hora en la zona del perfil).
  El panel sugiere el próximo día libre; LinkedIn mar/jue 9:00, Instagram lun/mié/vie 19:00.
- **Recordatorio**: el worker reclama las publicaciones vencidas (`SCHEDULED → REMINDED`, `SKIP
  LOCKED`), verifica que la aprobación siga vigente (mismo id, versión y hash; si no, cancela) y
  manda por Telegram un aviso y, aparte, el texto exacto para copiar. Si el envío falla, vuelve a
  `SCHEDULED`.
- **Marcar publicada** desde el panel: exige aprobación vigente, es idempotente, deja el contenido
  en `PUBLISHED` (ya no se edita ni se reaprueba).
- **Categoría** en `knowledge_items.categoria`: la sugiere el brief o el extractor IA y se corrige en
  el panel. El calendario avisa si dos publicaciones seguidas de un perfil repiten categoría.

## Consecuencias

- Cuando llegue la publicación por API, el publicador toma `publications` en `REMINDED`/`SCHEDULED`,
  verifica con `verificarAutorizacion` y registra el resultado (UNKNOWN ante timeout ambiguo).
- No hay reserva ni generación proactiva todavía (v0.4).
