import { defineConfig, loadEnv } from 'vite';
import { apiHandler } from './server/api.mjs';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [{
      name: 'vocalsheet-api',
      configureServer(server) {
        server.middlewares.use('/api', apiHandler(() => env.MUSIXMATCH_API_KEY));
      },
      configurePreviewServer(server) {
        server.middlewares.use('/api', apiHandler(() => env.MUSIXMATCH_API_KEY));
      },
    }],
    build: { target: 'es2022' },
  };
});
