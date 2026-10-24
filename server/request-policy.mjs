import { BlockList, isIP } from 'node:net';
import { fail } from './auth.mjs';

const normalizeAddress = value => {
  if (typeof value !== 'string' || !isIP(value)) return null;
  if (value.toLowerCase().startsWith('::ffff:') && isIP(value.slice(7)) === 4) return value.slice(7);
  return isIP(value) === 6 ? new URL(`http://[${value}]`).hostname.slice(1, -1) : value;
};

export function createRequestPolicy(env = process.env) {
  const publicOrigin = env.VOCALSHEET_PUBLIC_ORIGIN || '';
  let publicHost;
  if (publicOrigin) {
    let url;
    try { url = new URL(publicOrigin); } catch { /* Validated below. */ }
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin !== publicOrigin || url.hostname.includes('*')
      || (url.protocol === 'https:') !== (env.VOCALSHEET_SECURE_COOKIE === '1')) {
      throw new Error('VOCALSHEET_PUBLIC_ORIGIN deve essere un’origine HTTP/HTTPS esatta, senza percorso, coerente con VOCALSHEET_SECURE_COOKIE.');
    }
    publicHost = url.host;
  }
  const trusted = new BlockList();
  for (const entry of (env.VOCALSHEET_TRUSTED_PROXIES || '').split(',').map(value => value.trim()).filter(Boolean)) {
    const [address, prefix, extra] = entry.split('/');
    const family = isIP(address);
    if (!family || extra !== undefined || prefix !== undefined && (!/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > (family === 4 ? 32 : 128))) {
      throw new Error('VOCALSHEET_TRUSTED_PROXIES richiede indirizzi IP o subnet CIDR esplicite (senza /0).');
    }
    if (prefix === undefined) trusted.addAddress(address, family === 4 ? 'ipv4' : 'ipv6');
    else trusted.addSubnet(address, Number(prefix), family === 4 ? 'ipv4' : 'ipv6');
  }
  return {
    publicOrigin,
    checkHost(req) {
      if (publicHost && req.headers.host !== publicHost) throw fail(403, 'HOST_INVALID', 'Host della richiesta non consentito.');
    },
    clientAddress(req) {
      const peer = normalizeAddress(req.socket.remoteAddress);
      if (!peer || !trusted.check(peer, isIP(peer) === 4 ? 'ipv4' : 'ipv6')) return peer || 'unknown';
      // One edge proxy only: it must replace X-Forwarded-For with its TCP client's IP.
      // Chains, ports, Forwarded and X-Real-IP are deliberately not interpreted.
      return normalizeAddress(req.headers['x-forwarded-for']) || peer;
    },
  };
}
