import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Lista todos os arquivos gerados (JS/CSS de todas as telas) em /precache.json.
 * O service worker baixa essa lista na instalação: o app inteiro abre offline,
 * inclusive telas que a pessoa ainda não tinha visitado.
 */
const precacheList = (): Plugin => ({
  name: 'organiza-precache-list',
  apply: 'build',
  generateBundle(_opts, bundle) {
    const files = Object.keys(bundle).filter(f => /\.(js|css)$/.test(f)).map(f => `/${f}`);
    this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) });
  },
});

export default defineConfig(() => ({
  plugins: [react(), tailwindcss(), precacheList()],
  resolve: { alias: { '@': path.resolve(__dirname, '.') } },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Gráficos em um pacote separado: a tela abre antes de baixar o Recharts
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|scheduler|use-sync-external-store)\//.test(id)) return 'vendor';
          if (/node_modules\/(recharts|d3-[^/]+|victory-vendor|decimal\.js-light|internmap)\//.test(id)) return 'charts';
          if (id.includes('node_modules/lucide-react/')) return 'icons';
          return undefined;
        },
      },
    },
  },
  server: { hmr: process.env.DISABLE_HMR !== 'true' },
}));
