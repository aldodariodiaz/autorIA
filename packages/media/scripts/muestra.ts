// Genera imágenes de muestra en la carpeta pasada como argumento (para revisión visual).
import { writeFileSync } from "node:fs";
import { renderImagen, renderPlaca } from "../src/index.ts";

const dir = process.argv[2]!;
writeFileSync(`${dir}/flujo.png`, await renderImagen({
  tipo: "flujo",
  titulo: "Cada cliente se autentica con lo que puede sostener",
  subtitulo: "Personas y sistemas no pasan por la misma puerta",
  carriles: [
    { etiqueta: "Personas", pasos: ["Navegador", "Control de acceso", "Panel"] },
    { etiqueta: "Sistemas", pasos: ["Webhook", "Secreto propio", "API"] },
  ],
  columnas: [],
  destacado: "Secreto propio",
}));
writeFileSync(`${dir}/frase.png`, await renderImagen({
  tipo: "frase", titulo: "Cada credencial abre una sola puerta.", subtitulo: "Un token filtrado compromete una ruta, no todo el sistema.", carriles: [], columnas: [], destacado: "",
}));
writeFileSync(`${dir}/comparacion.png`, await renderImagen({
  tipo: "comparacion", titulo: "Puerto abierto vs. túnel saliente", subtitulo: "", carriles: [],
  columnas: [
    { titulo: "Puerto abierto", items: ["El router acepta conexiones entrantes", "La IP queda expuesta"] },
    { titulo: "Túnel saliente", items: ["La conexión sale desde adentro", "El proveedor entra en el modelo de confianza"] },
  ],
  destacado: "La conexión sale desde adentro",
}));
writeFileSync(`${dir}/placa1.png`, await renderPlaca({ titulo: "Exponer servicios sin abrir puertos", texto: "Cómo separar la autenticación de personas y de sistemas en tu propia infraestructura." }, 0, 5));
writeFileSync(`${dir}/placa2.png`, await renderPlaca({ titulo: "El problema", texto: "Un webhook no puede completar un login. Si lo obligás a pasar por la capa de personas, terminás debilitando la política." }, 1, 5));
console.log("ok");
