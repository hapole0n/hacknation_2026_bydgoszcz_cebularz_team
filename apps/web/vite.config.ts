import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The ports of the API and of this page come from the .env of the repository, as they do for the API itself.
try {
  process.loadEnvFile(path.resolve(import.meta.dirname, '../../.env'));
} catch {
  /* no .env */
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: { port: Number(process.env.WEB_PORT ?? 5173), proxy: { '/api': `http://localhost:${process.env.API_PORT ?? 3000}` } },
});
