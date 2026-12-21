# ADR 0001 — v0 personal: stack simplificado

- Estado: aceptado
- Fecha: 2026-12-20

## Contexto

`docs/AUTORIA.md` describe una plataforma multi-tenant (NestJS, Next.js, worker, Redis/BullMQ, Prisma, 12 workflows n8n, publicación por API). Hoy AutorIA tiene un único usuario y la prioridad es usarlo en producción lo antes posible, evolucionando por incrementos hacia SaaS.

## Decisión

| Documento maestro | v0 personal |
|---|---|
| NestJS + Next.js + worker | Next.js (panel + API) + worker Node, en un monorepo pnpm. Dominio en `packages/core`, sin dependencia de framework. |
| Redis + BullMQ | pg-boss (cola sobre PostgreSQL) |
| Prisma | Drizzle (pgvector nativo) |
| Auth/RBAC propio | Cloudflare Access delante del panel; API y MCP con token de servicio propio |
| Captura WhatsApp | Bot de Telegram (grammY): long polling en dev, webhook en atom |
| IA vía n8n | La app llama al LLM directo; prompts versionados en `prompts/`; salidas validadas con Zod |
| Publicación por API | Publicación manual asistida; APIs de LinkedIn/Instagram en v0.3 |
| Deploy | atom (homelab) + Cloudflare Tunnel en `autoria.didatic.dev` |

Se mantienen desde el día 1: `tenant_id` en toda entidad de negocio (un tenant sembrado), aprobación ligada a hash de versión inmutable, ninguna ruta de código publica sin aprobación vigente, original privado separado de contenido sanitizado, secretos fuera de git.

## Consecuencias

- Un solo deploy y menos infraestructura; migrar a NestJS/BullMQ es posible porque el dominio no depende de Next.js.
- Cloudflare Access debe excluir `/api/contributions`, `/api/mcp` y `/api/telegram`, que se autentican por token/secreto propio.
- Auth multiusuario, onboarding y facturación quedan para v1 SaaS.

## Roadmap

- v0.1: brief de aporte (Telegram + MCP) → borradores LinkedIn/Instagram → revisión/aprobación en panel → calendario → publicación manual con recordatorio.
- v0.2: audio/imagen en Telegram, notificaciones de pendientes.
- v0.3: publicación automática LinkedIn, luego Instagram; plantillas de imagen/carrusel.
- v0.4: generación proactiva con recuperación semántica y reserva.
- v1: SaaS (auth, multi-tenant activo, conectores MCP con OAuth).
