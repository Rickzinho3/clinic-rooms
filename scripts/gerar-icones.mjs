/**
 * Gera PNGs derivados da marca atual (cérebro) com respiro.
 *
 * A splash nativa e o ícone configurados no app.json usam diretamente
 * assets/logo-light.png e assets/logo-bold.png. Este script é para
 * gerar variantes locais com padding (ex.: ícone adaptativo sem a
 * máscara do Android cortar o desenho).
 *
 * Uso:
 *   npm install --no-save sharp && node scripts/gerar-icones.mjs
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

const light = await readFile(new URL("../assets/logo-light.svg", import.meta.url));
const bold = await readFile(new URL("../assets/logo-bold.svg", import.meta.url));

// [arquivo, tamanho final, fração ocupada pelo desenho, fundo]
const saidas = [
  ["icon.png", bold, 1024, 0.84, "#ffffff"],
  ["adaptive-icon.png", bold, 1024, 0.62, "transparent"],
  ["splash-icon.png", light, 1024, 0.72, "#ffffff"],
  ["favicon.png", bold, 64, 0.88, "#ffffff"],
];

for (const [nome, svg, tamanho, fracao, fundo] of saidas) {
  const desenho = Math.round(tamanho * fracao);
  const margem = Math.round((tamanho - desenho) / 2);
  await sharp(svg, { density: 384 })
    .resize(desenho, desenho)
    .extend({
      top: margem,
      bottom: tamanho - desenho - margem,
      left: margem,
      right: tamanho - desenho - margem,
      background: fundo,
    })
    .png()
    .toFile(new URL(`../assets/${nome}`, import.meta.url).pathname);
  console.log(`assets/${nome} (${tamanho}x${tamanho})`);
}
