# AutorIA

Tu conocimiento. Tu voz. Tu autoridad.

Convierte aportes del día a día (briefs desde Claude Code, ChatGPT, Orca o Telegram) en contenido para LinkedIn e Instagram, siempre con aprobación humana antes de publicar.

- Producto: [docs/AUTORIA.md](docs/AUTORIA.md)
- Deploy: [docs/deploy.md](docs/deploy.md)
- Alcance actual (v0 personal): [docs/adr/0001-v0-personal.md](docs/adr/0001-v0-personal.md)
- Contrato de entrada: [docs/adr/0002-brief-de-aporte.md](docs/adr/0002-brief-de-aporte.md)

## Requisitos

Node 24+, pnpm 10, Docker.

## Puesta en marcha local

```bash
cp .env.example .env      # completar SEED_OWNER_EMAIL
pnpm install
pnpm db:up                # PostgreSQL 16 + pgvector en 127.0.0.1:5472
pnpm db:migrate
pnpm db:seed              # tenant "personal" + perfiles LinkedIn/Instagram
pnpm test                 # unitarias + integración (usa la base autoria_test)
pnpm --filter @autoria/web dev   # panel en http://localhost:3470
pnpm worker                      # genera borradores (requiere ANTHROPIC_API_KEY)
pnpm demo                        # crea un aporte con borradores de ejemplo, sin IA
pnpm typecheck
```

Cambios de esquema: editar `packages/db/src/schema.ts` y correr `pnpm db:generate`.

## Estado

| Incremento | Estado |
|---|---|
| Contrato de brief (Zod, parseo YAML, hash) | hecho |
| PostgreSQL + Drizzle: Tenant, User, Membership, EditorialProfile, KnowledgeItem | hecho |
| Aislamiento por tenant e idempotencia de aportes (tests) | hecho |
| Panel Next.js (lista de aportes), `GET /api/health`, config validada | hecho |
| `POST /api/contributions` (Bearer token, JSON o YAML, idempotente) | hecho |
| MCP (`/api/mcp`, herramientas `autoria_enviar_aporte` y `autoria_listar_aportes`) + skill `/autoria` | hecho |
| Worker: generación de borradores LinkedIn (texto) e Instagram (carrusel) con Claude Opus 5.5, revisión determinística (fugas, resultados sin respaldo, límites), versiones inmutables con hash | hecho |
| Panel de revisión: vista previa LinkedIn/carrusel, edición como nueva versión, aprobar/rechazar ligado a versión+hash, historial | hecho |
| Categoría por aporte (extractor IA, editable, filtro en el panel) | hecho |
| Calendario: aprobación con fecha (ventana), huecos por perfil, aviso por Telegram con el texto listo, marcar publicada | hecho |
| Bot de Telegram: brief YAML o texto libre (extractor IA detecta no_mencionar), aviso con links al terminar | hecho |
| Publicación automática en LinkedIn (OAuth, token cifrado, UNKNOWN sin reintento automático) | hecho |
| Publicación automática en Instagram (render de placas) | pendiente |
| Audio en Telegram, MCP con OAuth (claude.ai/ChatGPT) | pendiente |

## Enviar un aporte por API

```bash
curl -X POST http://localhost:3470/api/contributions \
  -H "Authorization: Bearer $AUTORIA_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"autoria":1,"fuente":"claude-code","titulo":"...","que_hice":"..."}'
```

Respuestas: 201 creado · 200 ya existía · 401 token · 422 brief inválido (lista `problemas`) · 413 > 64 KB.

## Conectar Claude Code

```bash
claude mcp add --transport http --scope user autoria http://localhost:3470/api/mcp \
  --header "Authorization: Bearer $AUTORIA_API_TOKEN"
cp -r integrations/claude-code/skills/autoria ~/.claude/skills/
```

Desde cualquier sesión: `/autoria` o "mandá esto a AutorIA". El servidor web tiene que estar corriendo.
