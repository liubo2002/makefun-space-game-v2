import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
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

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryArtifacts(sourceRoot: string, targetRoot: string): void {
  mkdirSync(targetRoot, { recursive: true });
  const gameSource = join(sourceRoot, 'game');
  const gameTarget = join(targetRoot, 'game');
  cpSync(gameSource, gameTarget, { recursive: true });

  const shotsSource = join(sourceRoot, 'screenshots');
  const shotsTarget = join(targetRoot, 'screenshots');
  mkdirSync(shotsTarget, { recursive: true });
  if (existsSync(shotsSource)) {
    cpSync(shotsSource, shotsTarget, { recursive: true });
  }
}

function inspectGateRefusals(outDir: string, caps: DossierCaps): string[] {
  const issues: string[] = [];
  const gameDir = join(outDir, 'game');
  const maxEntries = caps.game_max_files ?? 993;
  const maxGameBytes = caps.game_max_bytes ?? 50331648;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    issues.push('game/ directory is missing — ensure entry/game/ exists with index.html at its root.');
  } else {
    let entryCount = 0;
    let totalBytes = 0;
    let hasIndex = false;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      const abs = rel === '' ? gameDir : join(gameDir, rel);
      for (const dirent of readdirSync(abs, { withFileTypes: true })) {
        const subRel = rel === '' ? dirent.name : `${rel}/${dirent.name}`;
        entryCount++;
        const pathBytes = Buffer.byteLength(subRel);
        if (pathBytes > maxPathBytes) {
          issues.push(`game/${subRel} path is ${pathBytes} bytes (max ${maxPathBytes}) — shorten file or folder names.`);
        }
        const stat = lstatSync(join(gameDir, subRel));
        if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile())) {
          issues.push(`game/${subRel} is not a plain file or directory — replace symlinks/special files with regular files.`);
        } else if (stat.isDirectory()) {
          stack.push(subRel);
        } else {
          totalBytes += stat.size;
          if (subRel === 'index.html') {
            hasIndex = true;
            if (stat.size > INDEX_HTML_MAX_BYTES) {
              issues.push(`game/index.html is ${stat.size} bytes (max ${INDEX_HTML_MAX_BYTES}) — move scripts/styles to external files.`);
            }
          }
        }
      }
    }
    if (!hasIndex) {
      issues.push('game/index.html is missing — add index.html at the root of game/.');
    }
    if (entryCount > maxEntries) {
      issues.push(`game/ has ${entryCount} entries (max ${maxEntries}) — prune unused files or bundle assets.`);
    }
    if (totalBytes > maxGameBytes) {
      issues.push(`game/ totals ${totalBytes} bytes (max ${maxGameBytes}) — reduce or compress large assets.`);
    }
  }

  const shotsDir = join(outDir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  if (!existsSync(shotsDir) || !lstatSync(shotsDir).isDirectory()) {
    issues.push('screenshots/ directory is missing — create screenshots/ with 3 or 4 PNG/JPEG images.');
  } else {
    const names = readdirSync(shotsDir)
      .filter((name) => !name.startsWith('.') && lstatSync(join(shotsDir, name)).isFile())
      .sort();
    if (names.length === 0) {
      issues.push('screenshots/ is empty — add 3 or 4 PNG/JPEG renders (<= 256 KiB each).');
    }
    if (names.length > maxShots) {
      issues.push(`screenshots/ has ${names.length} files (max ${maxShots}) — keep at most ${maxShots} images.`);
    }
    for (const name of names) {
      const full = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        issues.push(`screenshots/${name} has an invalid filename — use 1–128 chars of [A-Za-z0-9._-], not starting with . or -.`);
      }
      const size = lstatSync(full).size;
      if (size > maxShotBytes) {
        issues.push(`screenshots/${name} is ${size} bytes (max ${maxShotBytes}) — re-encode JPEG/PNG under 256 KiB.`);
      }
      const header = Buffer.alloc(8);
      const fd = openSync(full, 'r');
      try {
        readSync(fd, header, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = header.equals(pngSig);
      const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      if (!isPng && !isJpeg) {
        issues.push(`screenshots/${name} is not a valid PNG or JPEG — remove non-image files from screenshots/.`);
      }
    }
  }

  return issues;
}

function refusalReport(outDir: string, caps: DossierCaps, error: DossierError): string {
  const details = inspectGateRefusals(outDir, caps);
  const lines = [`main.ts: buildDossier refused this entry (${error.message})`];
  if (details.length > 0) {
    lines.push('Detected issues and how to fix them:');
    for (const item of details) {
      lines.push(`  - ${item}`);
    }
  } else {
    lines.push(`How to fix: verify caps (${error.limit ?? 'dossier rules'}) and re-run node main.ts.`);
  }
  return lines.join('\n');
}

function handIn(): void {
  copyEntryArtifacts(ROOT_DIR, OUTPUT_DIR);
  try {
    const dossierJson = buildDossier(OUTPUT_DIR, GATE_CAPS);
    writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossierJson);
  } catch (error) {
    if (!(error instanceof DossierError)) throw error;
    console.error(refusalReport(OUTPUT_DIR, GATE_CAPS, error));
    process.exit(1);
  }
}

handIn();
