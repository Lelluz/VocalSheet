import { testBackend, password, png } from '../helpers/database.mjs';
import { validateImage, validateCoverUrl } from '../../server/covers.mjs';

// The page and real extension use Vite; API requests are forwarded to a temporary
// real HTTP/SQLite server. Never create fixture accounts in the running user's DB.
export async function attachBackend(context, options = {}) {
  const backend = await testBackend({ fetchCover: async value => { validateCoverUrl(value); return validateImage(png, 'image/png'); }, ...options });
  await context.route('http://127.0.0.1:5173/api/**', async route => {
    const request = route.request();
    const headers = { ...request.headers(), origin: backend.origin };
    delete headers.host;
    try {
      const response = await route.fetch({ url: backend.origin + new URL(request.url()).pathname + new URL(request.url()).search, headers });
      await route.fulfill({ response });
    } catch { await route.abort().catch(() => {}); }
  });
  return backend;
}

export async function login(page, email = 'admin@example.test', value = password) {
  await page.locator('#access-form [name="email"]').fill(email);
  await page.locator('#access-form [name="password"]').fill(value);
  await page.locator('#access-form button[type="submit"]').click();
  await page.locator('[data-action="view-library"]').waitFor({ state: 'attached' });
}

export async function openSetlistAudio(page, id) {
  await page.locator(`[data-action="song-menu"][data-id="${id}"]`).click();
  await page.getByRole('dialog').locator(`[data-action="song-audio"][data-id="${id}"]`).click();
}
