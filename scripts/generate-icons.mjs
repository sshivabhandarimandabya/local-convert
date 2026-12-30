import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(root, 'public');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="glow" cx="82%" cy="10%" r="85%">
      <stop offset="0" stop-color="#1a4740"/>
      <stop offset="0.55" stop-color="#0c201d"/>
      <stop offset="1" stop-color="#07110f"/>
    </radialGradient>
    <linearGradient id="sheetA" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffab84"/>
      <stop offset="1" stop-color="#ff7e55"/>
    </linearGradient>
    <linearGradient id="sheetB" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fbf4e6"/>
      <stop offset="1" stop-color="#e9dfcb"/>
    </linearGradient>
    <linearGradient id="sheetC" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#9cead7"/>
      <stop offset="1" stop-color="#58c7b2"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="118" fill="url(#glow)"/>
  <circle cx="256" cy="256" r="208" fill="none" stroke="#e8f3ec" stroke-opacity="0.08" stroke-width="2"/>
  <g transform="rotate(-11 256 256)">
    <rect x="104" y="92" width="188" height="252" rx="36" fill="url(#sheetA)"/>
    <rect x="182" y="122" width="206" height="286" rx="40" fill="url(#sheetB)"/>
    <rect x="226" y="182" width="182" height="236" rx="36" fill="url(#sheetC)"/>
    <path d="M274 300h84m0 0-28-27m28 27-28 27" fill="none" stroke="#07110f" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <circle cx="404" cy="108" r="16" fill="#f4d27c"/>
</svg>`;

const symbolSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffab84"/><stop offset="1" stop-color="#ff7e55"/></linearGradient>
    <linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fbf4e6"/><stop offset="1" stop-color="#e9dfcb"/></linearGradient>
    <linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#9cead7"/><stop offset="1" stop-color="#58c7b2"/></linearGradient>
  </defs>
  <rect width="64" height="64" rx="15" fill="#0b1d1a"/>
  <g transform="rotate(-11 32 32)">
    <rect x="11" y="9" width="24" height="33" rx="5" fill="url(#a)"/>
    <rect x="21" y="13" width="26" height="37" rx="5.5" fill="url(#b)"/>
    <rect x="27" y="21" width="24" height="31" rx="5" fill="url(#c)"/>
    <path d="M33 37h12m0 0-4.5-4.5M45 37l-4.5 4.5" fill="none" stroke="#07110f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <circle cx="51" cy="13" r="2.6" fill="#f4d27c"/>
</svg>`;

await writeFile(resolve(publicDir, 'icon.svg'), svg);
await writeFile(resolve(publicDir, 'favicon.svg'), symbolSvg);

const iconBuffer = Buffer.from(svg);

async function png(size, name, resizeMode = 'contain') {
  await sharp(iconBuffer)
    .resize(size, size, {
      fit: resizeMode === 'cover' ? 'cover' : 'contain',
      background: { r: 7, g: 17, b: 15, alpha: 1 },
    })
    .png()
    .toFile(resolve(publicDir, name));
}

await png(192, 'pwa-192x192.png');
await png(512, 'pwa-512x512.png');
await png(180, 'apple-touch-icon.png');

// Maskable icon: the mark sits inside the central safe zone.
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#07110f"/>
  <circle cx="420" cy="80" r="280" fill="#123a34" opacity="0.65"/>
  <g transform="translate(256 256) scale(0.72) translate(-256 -256)">
    ${svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').replace(/<rect width="512" height="512" rx="118" fill="url\(#glow\)"\/>/, '')}
  </g>
</svg>`;
await sharp(Buffer.from(maskable)).resize(512, 512).png().toFile(resolve(publicDir, 'maskable-512x512.png'));

// Keep a copy of the master so the icons can be regenerated from one place.
console.log('icons: wrote SVG, PWA PNG, maskable, and Apple touch icons');
