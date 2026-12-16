import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const env = loadEnv(mode, root, 'API_');
  return {
    server: {
      proxy: {
        '/api/admin': { target: 'http://127.0.0.1:' + (env.API_PORT || '8000') },
      },
    },
  };
});
