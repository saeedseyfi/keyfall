import { readFileSync } from 'node:fs';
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

export default defineConfig({
  base: './',
  plugins: [react(), bravuraLicense()],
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
