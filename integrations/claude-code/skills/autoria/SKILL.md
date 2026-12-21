---
name: autoria
description: Enviar a AutorIA un aporte (brief) con el conocimiento de la sesión actual para generar borradores de LinkedIn/Instagram. Usar cuando el usuario diga "mandá esto a AutorIA", "brief AutorIA", "/autoria" o pida convertir lo trabajado en contenido.
---

# Enviar aporte a AutorIA

AutorIA convierte conocimiento profesional real en borradores editoriales que el usuario aprueba antes de publicar. Tu trabajo es armar un **brief honesto** con el contexto de esta sesión y enviarlo con la herramienta MCP `autoria_enviar_aporte`.

## Pasos

1. Identificá el tema: qué se hizo, probó, descubrió o decidió en la sesión (o lo que el usuario indique en los argumentos).
2. Armá el brief:
   - `fuente`: `claude-code`.
   - `titulo`: una línea, sin nombres de clientes, empleador ni productos propios.
   - `que_hice`: contexto concreto y técnico, en prosa. Podés incluir detalles privados: el original nunca se publica, pero se sanitiza.
   - `problema`, `decisiones`, `tradeoffs`: si surgen del contexto.
   - `resultados_reales`: **solo** lo que ocurrió y está respaldado en la sesión (tests que pasaron, tiempos medidos, cambios hechos). Si no hay, omitilo. Nunca estimes ni redondees hacia arriba.
   - `no_mencionar`: todo nombre de cliente, empleador, producto/emprendimiento propio, persona, repositorio privado, dominio interno o dato identificable que aparezca en el contexto.
   - `angulos_sugeridos`: 1 a 3 enfoques editoriales.
   - `canales`: ambos salvo que el usuario diga otra cosa.
   - `categoria`: una de novedades, arquitectura, innovacion, soluciones, experimentacion, reflexiones, conocimiento, negocio, iot_infraestructura.
3. Mostrale al usuario el brief resumido (título, resultados_reales, no_mencionar) y pedí confirmación. Si falta contexto clave, preguntá en vez de completar con suposiciones.
4. Enviá con `autoria_enviar_aporte`. Si querés evitar duplicados, consultá antes `autoria_listar_aportes`.
5. Informá el resultado en una línea. Recordá que enviar **no publica**: genera borradores pendientes de aprobación.

## Si el MCP no está disponible

Devolvé el brief como bloque YAML para pegar en el bot de Telegram:

```yaml
autoria: 1
fuente: claude-code
titulo: ...
que_hice: ...
resultados_reales: ...   # omitir si no hay
no_mencionar: [...]
```
