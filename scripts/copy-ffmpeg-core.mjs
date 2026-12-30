import { copyFile, mkdir, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = resolve(root, 'node_modules/@ffmpeg/core/dist/esm');
const targetDir = resolve(root, 'public/ffmpeg');
const files = ['ffmpeg-core.js', 'ffmpeg-core.wasm'];

await mkdir(targetDir, { recursive: true });
await mkdir(resolve(root, 'public/unrar'), { recursive: true });

for (const file of files) {
  const source = resolve(sourceDir, file);
  const target = resolve(targetDir, file);
  try {
    await stat(target);
    console.log(`ffmpeg core: ${file} already in public/ffmpeg`);
  } catch {
    await copyFile(source, target);
    console.log(`ffmpeg core: copied ${file}`);
  }
}

// RAR extraction engine (node-unrar-js compiled unrar library).
const unrarSource = resolve(root, 'node_modules/node-unrar-js/dist/js/unrar.wasm');
const unrarTarget = resolve(root, 'public/unrar/unrar.wasm');
try {
  await stat(unrarTarget);
  console.log('unrar core: unrar.wasm already in public/unrar');
} catch {
  await copyFile(unrarSource, unrarTarget);
  console.log('unrar core: copied unrar.wasm');
}
