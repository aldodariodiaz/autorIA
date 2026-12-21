# ADR 0002 — Brief de aporte como contrato único de entrada

- Estado: aceptado
- Fecha: 2026-12-20

## Contexto

El contexto real de cada tópico vive en las herramientas de IA donde trabaja el usuario (Claude Code, Claude, ChatGPT, Orca). Telegram sirve para ideas rápidas pero no tiene ese contexto. Hace falta que todo aporte llegue con la misma forma, sin importar el origen.

## Decisión

Todo aporte se normaliza a un **brief** versionado (`autoria: 1`), definido con Zod en `packages/contracts`:

| Campo | Obligatorio | Uso |
|---|---|---|
| `autoria` | sí | versión del contrato |
| `fuente` | sí | telegram, claude-code, claude, chatgpt, orca, panel, otro |
| `titulo` | sí | tópico |
| `que_hice` | sí | contexto principal |
| `problema` | no | |
| `decisiones` | no | lista |
| `tradeoffs` | no | |
| `resultados_reales` | no | única fuente válida de experiencia en primera persona; vacío ⇒ contenido conceptual |
| `no_mencionar` | no | alimenta al sanitizador; nunca sale publicado |
| `angulos_sugeridos` | no | lista |
| `canales` | no | linkedin, instagram (default: ambos) |
| `enlaces` | no | URLs de referencia |

Entradas, todas al mismo pipeline:

1. **MCP de AutorIA** (`autoria_enviar_aporte`): el modelo que tiene el contexto completa el brief. Claude Code primero (HTTP + token); claude.ai/ChatGPT en v1 (OAuth).
2. **Bloque YAML pegado en Telegram**: el bot detecta `autoria: 1`, valida y pide lo que falte.
3. **Idea suelta en Telegram**: un LLM la convierte en brief y pregunta por resultados reales y qué no mencionar.

El brief original se guarda como dato privado. La idempotencia usa el hash del brief canonicalizado.

## Consecuencias

- Agregar una herramienta nueva solo requiere que produzca el brief.
- Cambios incompatibles del contrato incrementan `autoria` y conviven por un tiempo.
