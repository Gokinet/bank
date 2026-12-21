/**
 * Генерация иконок PWA из SVG (без внешних ассетов).
 * Запуск: npm run icons
 * Результат: public/icons/icon-512.png, icon-192.png, maskable-512.png, apple-touch-icon.png
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'public', 'icons');

function buildSvg({ maskable = false, rounded = true } = {}) {
  const rx = rounded && !maskable ? 112 : 0;
  const symbol = maskable ? 'D₽' : 'D₽';
  const fontSize = maskable ? 168 : 232;
  const ringRadius = maskable ? 148 : 178;
  const baselineY = maskable ? 306 : 324;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#12453a"/>
      <stop offset="0.5" stop-color="#0b2130"/>
      <stop offset="1" stop-color="#070b15"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.2" cy="0.14" r="0.8">
      <stop offset="0" stop-color="#34d399" stop-opacity="0.62"/>
      <stop offset="0.5" stop-color="#34d399" stop-opacity="0.1"/>
      <stop offset="1" stop-color="#34d399" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="0.9" cy="0.95" r="0.6">
      <stop offset="0" stop-color="#38bdf8" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#38bdf8" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="text" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d1fae5"/>
      <stop offset="0.42" stop-color="#6ee7b7"/>
      <stop offset="1" stop-color="#10b981"/>
    </linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6ee7b7" stop-opacity="0.75"/>
      <stop offset="0.55" stop-color="#6ee7b7" stop-opacity="0.1"/>
      <stop offset="1" stop-color="#6ee7b7" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${rx}" fill="url(#glow)"/>
  <rect width="512" height="512" rx="${rx}" fill="url(#glow2)"/>
  <circle cx="256" cy="256" r="${ringRadius}" fill="none" stroke="url(#ring)" stroke-width="3"/>
  <circle cx="256" cy="256" r="${ringRadius - 22}" fill="none" stroke="#6ee7b7" stroke-opacity="0.08" stroke-width="2"/>
  <text x="256" y="${baselineY}" text-anchor="middle" font-family="'Segoe UI', 'Arial', 'DejaVu Sans', 'Liberation Sans', sans-serif" font-weight="800" font-size="${fontSize}" letter-spacing="-8" fill="url(#text)">${symbol}</text>
</svg>`;
}

async function render(svg, size, file) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(outDir, file));
  console.log('✓', file, `${size}x${size}`);
}

await mkdir(outDir, { recursive: true });

const roundedSvg = buildSvg({ maskable: false });
const maskableSvg = buildSvg({ maskable: true });

await render(roundedSvg, 512, 'icon-512.png');
await render(roundedSvg, 192, 'icon-192.png');
await render(maskableSvg, 512, 'maskable-512.png');
await render(buildSvg({ maskable: false, rounded: false }), 180, 'apple-touch-icon.png');
