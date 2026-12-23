# Deploy en atom (homelab)

Stack `autoria-prod` en `/home/dario/autoria-stack` (clon de este repo). El panel queda en `127.0.0.1:3470` y sale a internet solo por el Cloudflare Tunnel del nodo (`autoria.didatic.dev`), protegido con Cloudflare Access.

## Servicios

| Servicio | Rol |
|---|---|
| `db` | PostgreSQL 16 + pgvector, datos en `./data/postgres`, sin puerto publicado |
| `migrate` | aplica migraciones y termina; `web` y `worker` esperan a que termine bien |
| `web` | panel, API, MCP (`127.0.0.1:3470`) |
| `worker` | genera borradores; no arranca sin `ANTHROPIC_API_KEY` |

## Primera instalación

```bash
git clone https://github.com/aldodariodiaz/autorIA.git ~/autoria-stack && cd ~/autoria-stack
umask 077 && cat > .env <<EOT
POSTGRES_PASSWORD=$(openssl rand -hex 24)
AUTORIA_API_TOKEN=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')
AUTORIA_TENANT_SLUG=personal
SEED_OWNER_EMAIL=<tu email>
ANTHROPIC_API_KEY=
EOT
docker compose -f docker-compose.prod.yml up -d --build --wait web
docker compose -f docker-compose.prod.yml run --rm migrate node src/seed.ts
curl -s http://127.0.0.1:3470/api/health
```

Cargar `ANTHROPIC_API_KEY` en `.env` y levantar el worker:

```bash
docker compose -f docker-compose.prod.yml up -d --force-recreate worker   # --force-recreate: compose no detecta cambios en .env
```

## Actualizar

```bash
cd ~/autoria-stack && git pull && docker compose -f docker-compose.prod.yml up -d --build --wait && docker image prune -f
```

## Exposición pública

1. **Primero** Cloudflare Access (Zero Trust → Access → Applications), para que el panel nunca quede abierto:
   - App `autoria.didatic.dev` → política `yo` (Allow, tu email).
   - Apps de bypass (política Bypass, Everyone), que se autentican con su propio token: `autoria.didatic.dev/api/mcp`, `autoria.didatic.dev/api/contributions`, `autoria.didatic.dev/api/health`.
2. Después el túnel, en `/etc/cloudflared/config.yml`, antes del catch-all:
   ```yaml
   - hostname: autoria.didatic.dev
     service: http://localhost:3470
   ```
   ```bash
   cloudflared tunnel route dns homelab autoria.didatic.dev
   sudo systemctl restart cloudflared
   ```

## Verificación de Cloudflare Access

El panel identifica a cada persona por su membresía (ADR 0006). Con `CF_ACCESS_TEAM_DOMAIN` (p. ej. `equipo.cloudflareaccess.com`) y `CF_ACCESS_AUD` en `.env`, verifica la firma del token `Cf-Access-Jwt-Assertion` contra `https://<equipo>/cdn-cgi/access/certs` y toma el email del token; un token inválido equivale a no tener sesión. El AUD está en Zero Trust → Access → Applications → la app → "Application Audience (AUD) Tag"; si el panel y `/api` están en apps distintas, van los dos, separados por coma. Después de cambiarlas: `docker compose -f docker-compose.prod.yml up -d --force-recreate web`.

## Operación

- Logs: `docker compose -f docker-compose.prod.yml logs -f worker web`
- Base: `docker compose -f docker-compose.prod.yml exec db psql -U autoria`
- Pendiente: respaldo diario de la base (como `operaria`).

## Bot de Telegram

1. Variables en `.env`: `APP_BASE_URL=https://autoria.didatic.dev`, `TELEGRAM_BOT_TOKEN` (de @BotFather), `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 32`), `TELEGRAM_ALLOWED_USER_IDS` (IDs separados por coma; el bot le dice su ID a quien no está autorizado).
2. Cloudflare Access: agregar `autoria.didatic.dev/api/telegram` a la app de bypass `AutorIA API`.
3. Recrear web y worker: `docker compose -f docker-compose.prod.yml up -d --force-recreate web worker`.
4. Registrar el webhook: `docker compose -f docker-compose.prod.yml run --rm --no-deps -w /app/apps/worker worker node src/telegram-webhook.ts`.

## Instagram (publicación automática)

1. Cuenta de Instagram **profesional** y pública (didatic.ok).
2. Meta for Developers: app de la cartera comercial Didatic con el caso de uso "Administrar mensajes y contenido en Instagram". En **API setup with Unified login**: crear una configuración (token de usuario del sistema, cuenta de Instagram como activo, permisos `instagram_basic` e `instagram_content_publish`) y registrar la URL de redirección `https://autoria.didatic.dev/api/oauth/instagram/callback`.
3. Variables en `.env`: `META_APP_ID` y `META_APP_SECRET` (Configuración → Básica) y `META_INSTAGRAM_CONFIG_ID` (ID de la configuración).
4. Cloudflare Access: agregar `autoria.didatic.dev/api/publico` a la app de bypass `AutorIA API`. Ahí solo se sirven imágenes con firma HMAC y vencimiento de 2 h.
5. Recrear web y worker, y en `/conexiones` → **Conectar Instagram** (inicia sesión con Facebook y se elige la cuenta). El token no vence.
