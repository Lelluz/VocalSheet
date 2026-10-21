import { CHANNEL, SITE, isLocalApp, requestTarget, getLyricsPath } from './policy.js';
import { readMusixmatchPage } from './page-data.js';

const busy = new Set();
const fail = (code, message) => ({ ok: false, error: { code, message } });
const keyFor = tabId => `app-${tabId}`;

async function linkedTab(appTabId) {
  const key = keyFor(appTabId);
  const stored = (await chrome.storage.session.get(key))[key];
  if (!stored) return null;
  try { return await chrome.tabs.get(stored); }
  catch { await chrome.storage.session.remove(key); return null; }
}

async function focus(tab) {
  try {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch { /* A closed tab is reported by the next request. */ }
}

function isSiteTab(tab) {
  try { return new URL(tab.url).origin === SITE; } catch { return false; }
}

async function handle(message, sender) {
  const appTabId = sender.tab.id;
  if (message.action === 'STATUS') {
    const tab = await linkedTab(appTabId);
    return { ok: true, data: { installed: true, version: chrome.runtime.getManifest().version, tabOpen: !!tab, needsLogin: !!tab && !isSiteTab(tab) } };
  }
  if (message.action === 'DISCONNECT') {
    if (busy.has(appTabId)) return fail('BUSY', 'Attendi il completamento della richiesta in corso.');
    await chrome.storage.session.remove(keyFor(appTabId));
    return { ok: true, data: { installed: true, tabOpen: false } };
  }
  if (message.action === 'CONNECT') {
    let tab = await linkedTab(appTabId);
    // Never navigate an existing login page away while the user is signing in.
    if (!tab) {
      tab = await chrome.tabs.create({ url: 'about:blank', active: true });
      await chrome.storage.session.set({ [keyFor(appTabId)]: tab.id });
      tab = await chrome.tabs.update(tab.id, { url: `${SITE}/search` });
    }
    await focus(tab);
    return { ok: true, data: { installed: true, tabOpen: true } };
  }
  let target;
  try { target = requestTarget(message.action, message.payload); }
  catch (error) { return fail('INVALID_REQUEST', error.message); }
  const tab = await linkedTab(appTabId);
  if (!tab) return fail('NOT_CONNECTED', 'Premi “Collega Musixmatch” per aprire la scheda del sito.');
  if (!isSiteTab(tab)) {
    await focus(tab);
    return fail('LOGIN_REQUIRED', 'Completa il login nella scheda Musixmatch, torna qui e riprova.');
  }
  if (busy.has(appTabId)) return fail('BUSY', 'È già in corso una richiesta a Musixmatch. Attendi qualche istante.');
  busy.add(appTabId);
  try {
    await chrome.tabs.update(tab.id, { url: target });
    const deadline = Date.now() + 22000;
    // Normal browser navigation keeps first-party cookies, site refreshes and
    // Google login in the user's browser. No Cookie/token API is used.
    while (Date.now() < deadline) {
      const current = await chrome.tabs.get(tab.id);
      if (current.status === 'complete') {
        if (!isSiteTab(current)) {
          await focus(current);
          return fail('LOGIN_REQUIRED', 'Completa il login nella scheda Musixmatch, torna qui e riprova.');
        }
        if (current.url === target || message.action === 'LYRICS' && getLyricsPath(current.url)) {
          const [result] = await chrome.scripting.executeScript({
            target: { tabId: tab.id }, func: readMusixmatchPage, args: [message.action, target, null, message.payload?.trackId ?? null],
          });
          if (!result?.result?.ok) await focus(current);
          return result?.result || fail('SITE_UNAVAILABLE', 'Non è stato possibile leggere la pagina Musixmatch.');
        }
        await focus(current);
        return fail('PAGE_CHANGED', 'Musixmatch ha aperto una pagina diversa. Completa eventuali richieste del sito, poi riprova.');
      }
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    await focus(tab);
    return fail('TIMEOUT', 'Musixmatch sta impiegando troppo tempo. Controlla la scheda del sito e riprova.');
  } catch {
    return fail('TAB_UNAVAILABLE', 'La scheda Musixmatch è stata chiusa o non è accessibile. Premi “Collega Musixmatch” e riprova.');
  } finally { busy.delete(appTabId); }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.channel !== CHANNEL || sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab?.id || !isLocalApp(sender.url)) return;
  handle(message, sender).then(sendResponse).catch(() => sendResponse(fail('EXTENSION_ERROR', 'Il collegamento non è disponibile. Ricarica VocalSheet e riprova.')));
  return true;
});

chrome.tabs.onRemoved.addListener(async tabId => {
  const stored = await chrome.storage.session.get(null);
  const keys = Object.keys(stored).filter(key => key === keyFor(tabId) || stored[key] === tabId);
  if (keys.length) await chrome.storage.session.remove(keys);
});
