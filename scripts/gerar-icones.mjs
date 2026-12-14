/**
 * Gera os PNGs de ícone/splash a partir de assets/logo-black.svg.
 * Os PNGs são gerados localmente; só o splash-icon.png é commitado
 * (o app.json referencia ele e a build não gera os ícones).
 *
 * Uso:
 *   npm install --no-save sharp
 *   node scripts/gerar-icones.mjs
 *
 * Depois, aponte no app.json: "icon": "./assets/icon.png" e
 * android.adaptiveIcon.foregroundImage: "./assets/adaptive-icon.png".
 */
import { readFile } from "node:fs/promises";

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.error(
    "Falta o sharp. Rode: npm install --no-save sharp && node scripts/gerar-icones.mjs",
  );
  process.exit(1);
}

const svg = await readFile(new URL("../assets/logo-black.svg", import.meta.url));
const saidas = [
  ["icon.png", 1024],
  ["adaptive-icon.png", 1024],
  ["splash-icon.png", 1024],
  ["favicon.png", 64],
];
for (const [nome, tamanho] of saidas) {
  await sharp(svg, { density: 384 })
    .resize(tamanho, tamanho)
    .flatten({ background: "#ffffff" })
    .png()
    .toFile(new URL(`../assets/${nome}`, import.meta.url).pathname);
  console.log(`assets/${nome} (${tamanho}x${tamanho})`);
}

