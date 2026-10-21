// The native element stays mounted outside #app for its entire session, across page renders.
export class AudioPlayer {
  constructor(document, onError) {
    this.root = document.createElement('section'); this.root.className = 'audio-player'; this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Lettore audio');
    this.title = document.createElement('strong');
    this.label = document.createElement('label'); this.label.textContent = 'Versione audio';
    this.select = document.createElement('select'); this.select.setAttribute('aria-label', 'Versione audio'); this.label.append(this.select);
    this.audio = document.createElement('audio'); this.audio.controls = true; this.audio.preload = 'none'; this.audio.setAttribute('aria-label', 'Riproduzione audio');
    this.error = document.createElement('span'); this.error.setAttribute('role', 'alert');
    const close = document.createElement('button'); close.className = 'icon-button audio-player-close'; close.textContent = '×'; close.setAttribute('aria-label', 'Chiudi player');
    close.addEventListener('click', () => { const id = this.songId; this.reset(); this.onClose?.(id); });
    this.root.append(this.title, this.label, this.audio, this.error, close); document.body.append(this.root);
    this.select.addEventListener('change', () => this.setAsset(this.assets[this.select.value]));
    this.audio.addEventListener('error', () => { this.error.textContent = 'Audio non disponibile: controlla formato, connessione e accesso allo studio.'; onError?.(); });
    this.observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--audio-player-height', `${this.root.hidden ? 0 : this.root.getBoundingClientRect().height}px`);
    });
    this.observer.observe(this.root);
  }
  setAsset(asset) {
    const id = asset?.id || '';
    if (id === this.assetId) return;
    const hadSource = Boolean(this.assetId);
    if (hadSource) this.audio.pause();
    this.releaseTemporary();
    this.assetId = id; this.error.textContent = '';
    this.audio.removeAttribute('src');
    if (id) this.audio.src = `/api/audio/${encodeURIComponent(id)}`;
    // No play() call: changing song/version never autoplays.
    if (id || hadSource) this.audio.load();
  }
  preview(track, song) {
    // This URL comes only from the server's exact Deezer preview allowlist and stays transient.
    let url; try { url = new URL(track.preview); } catch { return; }
    if (url.protocol !== 'https:' || url.hostname !== 'cdnt-preview.dzcdn.net' || url.port || url.username || url.password) return;
    if (this.assetId) this.audio.pause();
    this.releaseTemporary();
    this.assetId = `preview-${track.id}`; this.title.textContent = `Anteprima Deezer: ${track.title}`;
    this.songId = song.id; this.kind = 'preview';
    this.audio.src = url.href; this.audio.load(); this.root.hidden = false;
    this.label.hidden = true; this.error.textContent = ''; document.body.classList.add('has-audio-player');
  }
  previewFile(file, song) {
    if (this.assetId) this.audio.pause();
    this.releaseTemporary(); this.temporaryUrl = URL.createObjectURL(file);
    this.assetId = 'temporary'; this.audio.src = this.temporaryUrl; this.audio.load(); this.error.textContent = '';
    this.songId = song.id; this.kind = 'temporary'; this.title.textContent = file.name; this.label.hidden = true; this.show();
  }
  releaseTemporary() { if (this.temporaryUrl) { URL.revokeObjectURL(this.temporaryUrl); this.temporaryUrl = null; } }
  sync(song, role) {
    this.label.hidden = false; this.kind = 'song';
    const changed = song?.id !== this.songId; this.songId = song?.id;
    if (changed) this.setAsset(null);
    this.assets = song?.audio || {};
    const roles = ['original', 'instrumental'].filter(role => this.assets[role]);
    this.root.hidden = !roles.length; document.body.classList.toggle('has-audio-player', Boolean(roles.length));
    this.title.textContent = song?.title || '';
    const previous = this.select.value;
    if (this.roles !== roles.join(',')) {
      this.select.replaceChildren(...roles.map(role => { const option = document.createElement('option'); option.value = role; option.textContent = role === 'original' ? 'Con voce' : 'Base senza voce'; return option; }));
      this.roles = roles.join(',');
    }
    this.select.value = roles.includes(role) ? role : !changed && roles.includes(previous) ? previous : roles[0] || '';
    this.setAsset(this.assets[this.select.value]);
  }
  show() { this.root.hidden = false; document.body.classList.add('has-audio-player'); }
  async play() {
    this.show();
    try { await this.audio.play(); }
    catch (error) { if (error.name !== 'AbortError') this.error.textContent = 'Impossibile avviare l’audio. Verifica formato, connessione e accesso oppure usa Riproduci.'; }
  }
  playSong(song, role) { this.sync(song, role); return this.play(); }
  refresh(songs) {
    if (!this.songId) return;
    const song = songs.find(item => item.id === this.songId);
    if (!song || this.kind === 'song' && song.audio?.[this.select.value]?.id !== this.assetId) return this.reset();
    if (this.kind === 'song') this.sync(song);
  }
  reset() { this.sync(null); this.kind = ''; }
}
