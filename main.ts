// MERIDIAN DRIFT — Sunset Coast Rally: the program that hands the entry in.
// It copies this repository's game/ and screenshots/ into /output (or
// $MAKEFUN_OUTPUT_DIR outside the grader) and writes /output/dossier.json
// with the vendored make.fun library. It only copies files and writes the
// dossier, so two runs always write the same bytes. When the dossier
// library refuses the entry, every refusal is printed and the run fails,
// so the problem is read locally instead of at grading time.
//
// Serve the game with `node serve.ts`, then open http://localhost:8080.
// Check the hand-in with:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// The caps the scorer applies (from the kit's gate): the text budget shapes
// the dossier's bytes; the rest refuse an entry the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(allRefusals(outDir, caps, err));
  process.exitCode = 1;
}

// ---- every refusal, not just the first -------------------------------------
// buildDossier stops at the first problem it meets. This walk finds all of
// them, each on its own line, so one run names everything to fix.

function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function readDir(path: string, shown: string, found: string[]) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    found.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

function checkGameTree(dir: string, caps: DossierCaps, found: string[]): void {
  const gameDir = join(dir, 'game');
  const maxFiles = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  if (!isDir(gameDir)) {
    found.push('dossier: game/ is missing or not a directory (it holds the static game files, its index.html at its root)');
    return;
  }
  let entries = 0;
  let totalBytes = 0;
  const perTop = new Map<string, number>();
  const longPaths: string[] = [];
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    for (const entry of readDir(rel === '' ? gameDir : join(gameDir, rel), shown, found)) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (Buffer.byteLength(path) > maxPath) {
        longPaths.push(`dossier cap: game/${path} is a path of ${Buffer.byteLength(path).toLocaleString('en-US')} bytes (max ${maxPath.toLocaleString('en-US')})`);
      }
      entries += 1;
      const top = path.split('/')[0]!;
      if (rel !== '') perTop.set(top, (perTop.get(top) ?? 0) + 1);
      const full = join(gameDir, path);
      const st = lstatSync(full);
      if (st.isDirectory()) stack.push(path);
      else if (st.isFile()) totalBytes += st.size;
      else found.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
    }
  }
  found.push(...longPaths.slice(0, 5));
  if (longPaths.length > 5) {
    found.push(`dossier cap: ... and ${(longPaths.length - 5).toLocaleString('en-US')} more paths under game/ over ${maxPath.toLocaleString('en-US')} bytes`);
  }
  if (entries > maxFiles) {
    const most = [...perTop.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([top, count]) => `game/${top}/ (${count.toLocaleString('en-US')})`);
    found.push(`dossier cap: game/ has ${entries.toLocaleString('en-US')} files and directories (max ${maxFiles.toLocaleString('en-US')})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
  }
  if (totalBytes > maxBytes) {
    found.push(`dossier cap: game/'s files come to ${totalBytes.toLocaleString('en-US')} bytes (max ${maxBytes.toLocaleString('en-US')})`);
  }
  const indexPath = join(gameDir, 'index.html');
  if (isDir(indexPath)) found.push('dossier: game/index.html is a directory, not the page');
  else if (!existsSync(indexPath)) found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  else if (lstatSync(indexPath).size > INDEX_HTML_MAX_BYTES) {
    found.push(`dossier cap: game/index.html is ${lstatSync(indexPath).size.toLocaleString('en-US')} bytes (max ${INDEX_HTML_MAX_BYTES.toLocaleString('en-US')})`);
  }
}

function checkScreenshots(dir: string, caps: DossierCaps, found: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return;
  }
  const names = readDir(shotsDir, 'screenshots/', found)
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (names.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (names.length > maxShots) {
    found.push(`dossier cap: screenshots/ has ${names.length.toLocaleString('en-US')} files (max ${maxShots.toLocaleString('en-US')}): ${names.join(', ')}`);
  }
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of names) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const path = join(shotsDir, name);
    const bytes = lstatSync(path).size;
    if (bytes > maxShotBytes) {
      found.push(`dossier cap: screenshots/${name} is ${bytes.toLocaleString('en-US')} bytes (max ${maxShotBytes.toLocaleString('en-US')})`);
    }
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    if (!head.equals(pngMagic) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images)`);
    }
  }
}

function allRefusals(dir: string, caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    checkGameTree(dir, caps, found);
    checkScreenshots(dir, caps, found);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below
    // still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
