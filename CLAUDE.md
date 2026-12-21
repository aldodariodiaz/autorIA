# AutorIA — instrucciones para agentes

Fuente de verdad de producto: [docs/AUTORIA.md](docs/AUTORIA.md). Alcance actual (v0 personal): [docs/adr/0001-v0-personal.md](docs/adr/0001-v0-personal.md). Contrato de entrada: [docs/adr/0002-brief-de-aporte.md](docs/adr/0002-brief-de-aporte.md). Las decisiones nuevas se registran como ADR en `docs/adr/`.

## Invariantes (no negociables)

- Nada se publica sin aprobación humana vigente de **esa** versión (hash coincidente), canal y cuenta. Editar texto, assets, destino o ventana invalida la aprobación.
- Ni un LLM ni n8n autorizan publicaciones. El revisor IA no reemplaza la aprobación.
- No inventar experiencias, clientes, métricas ni resultados. Sin `resultados_reales` ⇒ contenido conceptual.
- El aporte original es privado; lo público sale solo de contenido sanitizado. Nunca mencionar clientes, empleador ni lo listado en `no_mencionar`.
- Toda entidad de negocio lleva `tenant_id`; toda consulta filtra por tenant.
- Secretos solo en `.env` (gitignoreado) o en el entorno; nunca en logs, prompts ni commits.
- Una publicación confirmada no se reenvía; un timeout ambiguo queda UNKNOWN y se reconcilia.
- No publicar en redes reales sin autorización explícita del usuario para esa prueba.

## Estructura

- `apps/web` — Next.js: panel, API, MCP, webhook Telegram.
- `apps/worker` — jobs (pg-boss): generación, recordatorios.
- `packages/contracts` — esquemas Zod (brief, salidas IA).
- `packages/db` — Drizzle: esquema y migraciones.
- `packages/core` — dominio sin dependencias de framework.
- `packages/ai` — clientes LLM y prompts.

## Comandos

- `pnpm install` · `pnpm test` · `pnpm typecheck` · `pnpm db:up` · `pnpm db:migrate` · `pnpm --filter @autoria/web dev` (puerto 3470) · `pnpm worker`
