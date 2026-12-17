// Le fonti dei soli tempi non sono provenienze ammesse per il testo.
export const catalogId = id => typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id));

const label = (value, limit) => typeof value === 'string' && value.trim() && value.length <= limit
  && value.isWellFormed() && !/[\u0000-\u001f\u007f]/.test(value);

export function isCatalogOrigin(origin) {
  if (!origin || typeof origin !== 'object' || Array.isArray(origin) || !catalogId(origin.externalId)) return false;
  const keys = ['source', 'externalId', 'credits'];
  if (origin.credits !== undefined && !label(origin.credits, 4000)) return false;
  if (origin.source === 'unison') {
    keys.push('videoId', 'curatorId', 'curator');
    if (typeof origin.videoId !== 'string' || !/^[\w-]{11}$/.test(origin.videoId)
      || typeof origin.curatorId !== 'string' || !/^[a-f0-9]{64}$/.test(origin.curatorId)
      || !label(origin.curator, 200)) return false;
  } else if (origin.source !== 'paxsenix') return false;
  return Object.keys(origin).every(key => keys.includes(key));
}

function attribution(origin, link) {
  const site = 'https://unison.betterlyrics.org/';
  return origin.source === 'unison' ? [link(site + 'song/' + origin.videoId, 'Lyrics from Unison'),
    link(site + 'curator/' + origin.curatorId, origin.curator)] : [];
}

export function timingCredits({ format, ...origin } = {}, escape) {
  if (!isCatalogOrigin(origin)) return '';
  const credits = attribution(origin, (url, title) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${escape(title)}</a>`);
  if (origin.credits) credits.push(escape(origin.credits));
  return credits.length ? `<small class="timing-credits">${credits.join(' · ')}</small>` : '';
}

export function lrcCredits(origin) {
  if (!isCatalogOrigin(origin)) return '';
  const credits = attribution(origin, (url, title) => title.replace(/[\[\]<>\u2028\u2029]/g, ' ') + ' (' + url + ')');
  return '[by:Tempi · ' + (credits.join(' · ') || 'Paxsenix · ' + origin.externalId) + ']\n';
}
