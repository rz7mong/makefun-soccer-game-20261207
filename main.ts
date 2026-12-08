// main.ts — hand-in: copies game/ + screenshots/ into the output directory
// and writes dossier.json via vendor/makefun-game.ts (stdlib only).
// Run: MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? 'out';

const gameDir = join(root, 'game');
const shotsDir = join(root, 'screenshots');
if (!existsSync(gameDir)) throw new Error('main.ts: game/ is missing');
if (!existsSync(shotsDir)) throw new Error('main.ts: screenshots/ is missing');

// Hapus hanya ISI out, jangan pernah out itu sendiri (/output di grader
// adalah mount point milik root; menghapusnya = EACCES -> exit 1).
if (existsSync(out)) {
  for (const entry of readdirSync(out)) rmSync(join(out, entry), { recursive: true, force: true });
}
mkdirSync(join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

const dossier = buildDossier(out, {
  text_max_bytes: 1572864, // 1.5 MiB
  screenshots: { max: 4, max_bytes: 262144 }, // 256 KiB each
  game_max_files: 993,
  game_max_bytes: 50331648, // 48 MiB
});
writeFileSync(join(out, 'dossier.json'), dossier);
console.log(`dossier.json: ${dossier.byteLength} bytes -> ${out}/dossier.json`);
