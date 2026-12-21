// Genera src/recursos.ts con fuentes (woff) embebidas en base64: sin lecturas de disco en runtime.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const b64 = (p) => readFileSync(p).toString("base64");
const fuente = (pkg, archivo) => b64(require.resolve(`${pkg}/files/${archivo}`));

const salida = `// GENERADO por scripts/generar-recursos.mjs — no editar a mano.
// Fuentes: Hanken Grotesk y JetBrains Mono (SIL OFL, vía @fontsource).
export const HANKEN_400 = "${fuente("@fontsource/hanken-grotesk", "hanken-grotesk-latin-400-normal.woff")}";
export const HANKEN_600 = "${fuente("@fontsource/hanken-grotesk", "hanken-grotesk-latin-600-normal.woff")}";
export const MONO_500 = "${fuente("@fontsource/jetbrains-mono", "jetbrains-mono-latin-500-normal.woff")}";
`;
writeFileSync(new URL("../src/recursos.ts", import.meta.url), salida);
console.log(`recursos.ts: ${(salida.length / 1024).toFixed(0)} KB`);
