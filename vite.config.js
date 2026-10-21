import { defineConfig, loadEnv } from 'vite';
import { appApi } from './server/app-api.mjs';
import { databasePath } from './server/db.mjs';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of ['VOCALSHEET_DB', 'VOCALSHEET_SECURE_COOKIE', 'VOCALSHEET_DIAGNOSTICS']) {
    if (process.env[key] === undefined && env[key] !== undefined) process.env[key] = env[key];
  }
  const install = server => {
    const api = appApi();
    server.middlewares.use('/api', api);
    server.httpServer?.once('close', () => api.close());
  };
  return {
    server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/**', '**/data/**', '**/*.sqlite*', '**/*.db*',
      ...['', '-wal', '-shm', '.restore'].map(suffix => (databasePath() + suffix).replaceAll('\\', '/'))] } },
    plugins: [{
      name: 'vocalsheet-api',
      configureServer(server) {
        install(server);
      },
      configurePreviewServer(server) {
        install(server);
      },
    }],
    build: { target: 'es2022' },
  };
});
