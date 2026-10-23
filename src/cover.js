// Historical /covers/*.svg values remain backup sentinels, without fetching assets.
export const coverUrl = value => /^\/api\/covers\/[a-zA-Z0-9_-]+$/.test(value || '') || /^https:\/\//.test(value || '') ? value : '';
export const coverSymbol = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="3"/><ellipse cx="18" cy="16" rx="3" ry="3"/></svg>';
export function coverHTML(song, cls, escape) {
  const url = coverUrl(song.cover);
  return `<span class="cover cover-placeholder ${cls}" role="img" aria-label="Copertina di ${escape(song.album || song.title)}">${coverSymbol}${url ? `<img src="${escape(url)}" alt="" loading="lazy" />` : ''}</span>`;
}
export function failCover(image) {
  if (image.parentElement?.classList.contains('cover-placeholder')) image.remove();
}
