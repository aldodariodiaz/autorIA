// Service worker mínimo para que el panel sea instalable. No guarda nada en caché: el panel es
// privado y debe mostrar siempre datos actuales. Sin conexión, el navegador muestra su error.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
