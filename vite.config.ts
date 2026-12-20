import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Ships the Bravura licence with the build: the notation glyphs come from that font. */
function bravuraLicense(): Plugin {
  return {
    name: 'bravura-license',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/Bravura-OFL.txt',
        source: readFileSync(new URL('./licenses/Bravura-OFL.txt', import.meta.url), 'utf8'),
      });
    },
  };
}

/**
 * Writes the service worker, sw.js, next to index.html: src/sw.js with the list of the
 * build's files to keep offline and a version that changes whenever one of them does. The
 * screenshots are only for the browser's install dialog, so they stay online.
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
        const versioned = fill(source, "const VERSION = 'dev';", `const VERSION = '${hash.digest('hex').slice(0, 12)}';`);
        writeFileSync(join(outDir, 'sw.js'), fill(versioned, 'const FILES = [];', `const FILES = ${JSON.stringify(files)};`));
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
  plugins: [react(), bravuraLicense(), serviceWorker()],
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
