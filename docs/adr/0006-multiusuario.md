# ADR 0006 — Plataforma multiusuario simple

Estado: aceptado (2026-12-22)

## Contexto

AutorIA funciona en producción para un único tenant fijo (`AUTORIA_TENANT_SLUG`) en el panel, la API, MCP, Telegram y el worker. El objetivo es sumar otros usuarios, cada uno con sus redes, sin construir todavía registro abierto, contraseñas ni cobro automático.

## Decisión

- **Login: Cloudflare Access.** El panel identifica a la persona por `cf-access-authenticated-user-email` y busca su tenant en `users` + `memberships`, que ya existen. Un email sin membresía no ve nada. Invitar a alguien es sumar su email a la política de Access y crear su usuario, tenant y membresía. El cambio queda encapsulado en `sesion()`: reemplazar Access por un login propio no toca el resto.
- **Un solo bot de Telegram para todos.** Cada usuario vincula su chat desde el panel con `t.me/<bot>?start=<código>` (código de un solo uso, con vencimiento). Los aportes se asignan al tenant por chat, y los recordatorios van al chat de cada tenant. Un chat sin vincular recibe solo las instrucciones para vincularse.
- **MCP y `/autoria`: una clave por tenant**, generada en el panel; se guarda solo su hash y se muestra una vez.
- **Cada usuario conecta su propio LinkedIn e Instagram** desde Conexiones, que ya funciona por cuenta. Mientras la app de Meta esté en modo desarrollo, cada usuario de Instagram se agrega como tester. La revisión de Meta (App Review) queda para cuando haga falta abrirlo.
- **Perfil editable:** la voz, la audiencia, las restricciones (`no_mencionar`), la identidad visual y los horarios salen del perfil editorial de cada tenant, no del código. La configuración actual queda como la del tenant `personal`.
- **Cobro por uso, a mes vencido.** No hay cupo: cada tenant publica lo que quiera durante el mes y al cierre se le cobra lo usado. La unidad es la publicación confirmada (`PUBLISHED`) en una red: un post de LinkedIn y su carrusel de Instagram son 2. Cuenta el mes de `publicada_en` en hora de Argentina. No se cobra lo que quedó UNKNOWN hasta que se reconcilie como publicado, ni lo cancelado. El panel muestra a cada tenant su consumo del mes en curso, y a la administración el de todos, para facturar. Generar borradores no se cobra, pero tiene un tope diario de aportes por tenant para acotar el gasto de LLM. La facturación y el cobro son manuales por ahora.

## Fuera de alcance

Registro abierto, cobro automático, revisión de Meta y mudanza a la nube.

## Consecuencias

- Toda entrada (panel, API, MCP, Telegram) resuelve el tenant por la identidad de quien llama, nunca por configuración.
- Con datos de terceros, el backup diario automático y los tests de aislamiento entre tenants pasan a ser obligatorios antes del primer usuario externo.
- Access gratis admite hasta 50 usuarios: superarlo implica pagar Access o implementar login propio.
