import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import manifest from './manifest.json' with { type: 'json' };

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Remove public/samples from dist — test-only data, not needed in production
const excludeTestSamples = {
  name: 'exclude-test-samples',
  closeBundle() {
    const dir = path.resolve(__dirname, 'dist/samples');
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true });
  },
};

export default defineConfig(({ mode }) => {
  const input = { panel: path.resolve(__dirname, 'dwrpanel.html') };

  if (mode !== 'production') {
    input.test = path.resolve(__dirname, 'test.html');
  }

  return {
    plugins: [react(), crx({ manifest }), ...(mode === 'production' ? [excludeTestSamples] : [])],
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    build: {
      minify: false,
      rollupOptions: {
        input,
        external: (id) => id.endsWith('.test.js'),
      },
    },
  };
});
