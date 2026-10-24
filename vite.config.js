import { defineConfig, loadEnv } from 'vite';
import { appApi } from './server/app-api.mjs';
import { databasePath } from './server/db.mjs';
import { mediaPath } from './server/audio-storage.mjs';
import { audioInstallerPath } from './server/audio-installer.mjs';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of ['VOCALSHEET_DB', 'VOCALSHEET_SECURE_COOKIE', 'VOCALSHEET_DIAGNOSTICS', 'VOCALSHEET_MEDIA_DIR', 'VOCALSHEET_AUDIO_MAX_BYTES', 'VOCALSHEET_AUDIO_MAX_SECONDS', 'VOCALSHEET_AUDIO_QUOTA_BYTES', 'VOCALSHEET_AUDIO_UPLOADS', 'VOCALSHEET_DEEZER_ARL', 'VOCALSHEET_YTDLP_PATH', 'VOCALSHEET_FFMPEG_PATH', 'VOCALSHEET_AUDIO_INSTALLER']) {
    if (process.env[key] === undefined && env[key] !== undefined) process.env[key] = env[key];
  }
  const install = server => {
    const api = appApi();
    server.middlewares.use('/api', api);
    server.httpServer?.once('close', () => api.close());
  };
  return {
    optimizeDeps: { include: ['@soundtouchjs/worklet-base'] },
    server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/**', '**/data/**', '**/*.sqlite*', '**/*.db*',
      audioInstallerPath().replaceAll('\\', '/'),
      mediaPath().replaceAll('\\', '/') + '/**',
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
