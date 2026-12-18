import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';

// For production builds the API address in .env.production wins. A VITE_API_URL
// set in the Vercel project would otherwise override the file and keep the admin
// pointing at an old server after the file has been changed.
function apiUrlFromFile(mode) {
  const file = new URL(`./.env.${mode}`, import.meta.url);
  if (!existsSync(file)) return null;
  const m = readFileSync(file, 'utf8').match(/^\s*VITE_API_URL\s*=\s*(\S+)/m);
  return m ? m[1] : null;
}

export default defineConfig(({ command, mode }) => {
  const apiUrl = command === 'build' ? apiUrlFromFile(mode) : null;
  return {
    plugins: [react()],
    server: { port: 5175 },
    ...(apiUrl && { define: { 'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl) } }),
  };
});
