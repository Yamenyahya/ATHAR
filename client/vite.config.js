import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* In development the browser talks to Vite (port 5173) and Vite forwards /api to the Express server (port 3001),
 * so cookies are first-party and no CORS setup is needed. */
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3001' } },
  preview: { port: 4173, proxy: { '/api': 'http://localhost:3001' } },
});
