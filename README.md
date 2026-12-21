# AutorIA

Tu conocimiento. Tu voz. Tu autoridad.

Convierte aportes del día a día (briefs desde Claude Code, ChatGPT, Orca o Telegram) en contenido para LinkedIn e Instagram, siempre con aprobación humana antes de publicar.

- Producto: [docs/AUTORIA.md](docs/AUTORIA.md)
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
pnpm typecheck
```

Cambios de esquema: editar `packages/db/src/schema.ts` y correr `pnpm db:generate`.

## Estado

| Incremento | Estado |
|---|---|
| Contrato de brief (Zod, parseo YAML, hash) | hecho |
| PostgreSQL + Drizzle: Tenant, User, Membership, EditorialProfile, KnowledgeItem | hecho |
| Aislamiento por tenant e idempotencia de aportes (tests) | hecho |
| Panel Next.js + health check + config validada | pendiente |
| Bot de Telegram, MCP, generación de borradores | pendiente |
