import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Ships the licences in licenses/ with the build: of the notation glyphs, and of the models that read video. */
function licenses(): Plugin {
  return {
    name: 'licenses',
    apply: 'build',
    generateBundle() {
      const dir = new URL('./licenses/', import.meta.url);
      for (const name of readdirSync(dir)) this.emitFile({ type: 'asset', fileName: `licenses/${name}`, source: readFileSync(new URL(name, dir), 'utf8') });
    },
  };
}

/** What only the video checks load: too large to keep offline before a check needs it. */
const VIDEO_FILES = /^assets\/(vision_wasm_internal|hand_landmarker|pose_landmarker_full)-.*\.(js|wasm|task)$/;

/**
 * Writes the service worker, sw.js, next to index.html: src/sw.js with the list of the
 * build's files to keep offline, those to keep once they are used, and a version that
 * changes whenever one of them does. The screenshots are only for the browser's install
 * dialog, so they stay online.
 */
function serviceWorker(): Plugin {
  let outDir = '';
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle: {
      order: 'post',
      handler() {
        const files = filesIn(outDir).filter((f) => f !== 'sw.js' && !f.startsWith('screenshots/'));
        const hash = createHash('sha256');
        for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
        const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
        const later = files.filter((f) => VIDEO_FILES.test(f));
        if (later.length !== 4) throw new Error(`Expected the 4 files of the video checks, found ${later.join(', ')}`);
        const filled = [
          ["const VERSION = 'dev';", `const VERSION = '${hash.digest('hex').slice(0, 12)}';`],
          ['const FILES = [];', `const FILES = ${JSON.stringify(files.filter((f) => !later.includes(f)))};`],
          ['const LATER = [];', `const LATER = ${JSON.stringify(later)};`],
        ].reduce((text, [line, by]) => fill(text, line, by), source);
        writeFileSync(join(outDir, 'sw.js'), filled);
      },
    },
  };
}

/** Every file under dir, as paths relative to it with forward slashes. */
function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)).split('\\').join('/'))
    .sort();
}

/** source with its one copy of line replaced by filled. */
function fill(source: string, line: string, filled: string): string {
  if (source.split(line).length !== 2) throw new Error(`src/sw.js needs the line ${line} exactly once`);
  return source.replace(line, () => filled);
}

export default defineConfig({
  base: './',
  plugins: [react(), licenses(), serviceWorker()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    license: { fileName: 'licenses/dependencies.md' },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
