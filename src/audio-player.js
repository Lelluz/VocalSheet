import { createElement, Play, Pause, Volume2, VolumeX, X, ChevronDown } from 'lucide';
import { GeneratedAudioPreview } from './audio-generated-preview.js';

const timeLabel = value => {
  const seconds = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
const playerIcon = node => {
  const svg = createElement(node); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('stroke-width', '1.65');
  return svg;
};

// The media element stays mounted outside #app for its entire session, across page renders.
export class AudioPlayer {
  constructor(document, onError) {
    this.root = document.createElement('section'); this.root.className = 'audio-player'; this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Lettore audio');
    this.audio = document.createElement('audio'); this.audio.preload = 'none'; this.audio.hidden = true;
    this.toggle = document.createElement('button'); this.toggle.className = 'audio-player-toggle'; this.toggle.type = 'button';
    this.toggle.addEventListener('click', () => this.audio.paused ? this.play() : this.audio.pause());
    this.position = document.createElement('span'); this.position.className = 'audio-player-time audio-player-position';
    this.duration = document.createElement('span'); this.duration.className = 'audio-player-time';
    this.seek = document.createElement('input'); this.seek.type = 'range'; this.seek.min = '0'; this.seek.max = '0'; this.seek.step = '0.1'; this.seek.value = '0';
    this.seek.setAttribute('aria-label', 'Posizione audio');
    this.seek.addEventListener('input', () => {
      if (Number.isFinite(this.audio.duration) || this.kind === 'generated') this.audio.currentTime = Number(this.seek.value);
      this.updateProgress();
    });
    const timeline = document.createElement('div'); timeline.className = 'audio-player-timeline'; timeline.append(this.position, this.seek, this.duration);
    this.mute = document.createElement('button'); this.mute.type = 'button'; this.mute.className = 'icon-button audio-player-mute';
    this.mute.addEventListener('click', () => {
      if (!this.audio.volume) { this.audio.volume = 1; this.audio.muted = false; }
      else this.audio.muted = !this.audio.muted;
    });
    this.volume = document.createElement('input'); this.volume.type = 'range'; this.volume.min = '0'; this.volume.max = '1'; this.volume.step = '0.01';
    this.volume.setAttribute('aria-label', 'Volume');
    this.volume.addEventListener('input', () => { this.audio.volume = Number(this.volume.value); this.audio.muted = false; });
    const volume = document.createElement('div'); volume.className = 'audio-player-volume'; volume.append(this.mute, this.volume);
    this.cover = document.createElement('img'); this.cover.className = 'audio-player-cover'; this.cover.alt = '';
    this.cover.addEventListener('error', () => { if (this.cover.getAttribute('src') !== '/covers/fallback.svg') this.cover.src = '/covers/fallback.svg'; });
    this.title = document.createElement('strong'); this.artist = document.createElement('span');
    const copy = document.createElement('div'); copy.className = 'audio-player-copy'; copy.append(this.title, this.artist);
    const track = document.createElement('div'); track.className = 'audio-player-track'; track.append(this.cover, copy);
    this.label = document.createElement('label'); this.label.className = 'audio-player-version';
    this.select = document.createElement('select'); this.select.setAttribute('aria-label', 'Versione audio'); this.label.append(this.select, playerIcon(ChevronDown));
    this.error = document.createElement('span'); this.error.setAttribute('role', 'alert');
    const close = document.createElement('button'); close.type = 'button'; close.className = 'icon-button audio-player-close'; close.append(playerIcon(X)); close.setAttribute('aria-label', 'Chiudi player'); close.title = 'Chiudi player';
    close.addEventListener('click', () => { const id = this.songId; this.reset(); this.onClose?.(id); });
    this.root.append(this.toggle, timeline, volume, track, this.label, close, this.error, this.audio); document.body.append(this.root);
    this.select.addEventListener('change', () => this.setAsset(this.assets[this.select.value]));
    for (const event of ['play', 'pause', 'ended', 'emptied']) this.audio.addEventListener(event, () => this.updatePlayback());
    for (const event of ['timeupdate', 'durationchange', 'loadedmetadata', 'emptied']) this.audio.addEventListener(event, () => this.updateProgress());
    this.audio.addEventListener('volumechange', () => this.updateVolume());
    this.updatePlayback(); this.updateProgress(); this.updateVolume();
    this.audio.addEventListener('error', () => { this.error.textContent = 'Audio non disponibile: controlla formato, connessione e accesso allo studio.'; onError?.(); });
    this.observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--audio-player-height', `${this.root.hidden ? 0 : this.root.getBoundingClientRect().height}px`);
    });
    this.observer.observe(this.root);
  }
  updatePlayback() {
    const paused = this.audio.paused;
    this.toggle.replaceChildren(playerIcon(paused ? Play : Pause));
    this.toggle.setAttribute('aria-label', paused ? 'Riproduci' : 'Pausa'); this.toggle.title = paused ? 'Riproduci' : 'Pausa';
  }
  updateProgress() {
    if (this.kind === 'generated') {
      const ranges = this.audio.buffered, available = ranges.length > 0;
      const start = available ? ranges.start(0) : 0, end = available ? ranges.end(ranges.length - 1) : 0;
      this.seek.disabled = !available; this.seek.min = String(start); this.seek.max = String(end); this.seek.value = String(this.audio.currentTime || start);
      this.seek.setAttribute('aria-label', 'Posizione nella finestra di anteprima disponibile');
      this.seek.setAttribute('aria-valuetext', `${timeLabel(this.audio.currentTime)}; disponibile da ${timeLabel(start)} a ${timeLabel(end)}`);
      this.seek.style.setProperty('--range-fill', `${end > start ? (this.audio.currentTime - start) / (end - start) * 100 : 0}%`);
      this.position.textContent = timeLabel(this.audio.currentTime); this.duration.textContent = available ? timeLabel(end) : '—:——';
      return;
    }
    this.seek.min = '0'; this.seek.setAttribute('aria-label', 'Posizione audio');
    const duration = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    const position = duration ? Math.min(this.audio.currentTime, duration) : 0;
    this.seek.disabled = !duration; this.seek.max = String(duration); this.seek.value = String(position);
    this.seek.style.setProperty('--range-fill', `${duration ? position / duration * 100 : 0}%`);
    this.position.textContent = timeLabel(position); this.duration.textContent = duration ? timeLabel(duration) : '—:——';
    this.seek.setAttribute('aria-valuetext', `${timeLabel(position)} di ${timeLabel(duration)}`);
  }
  updateVolume() {
    const volume = this.audio.muted ? 0 : this.audio.volume;
    this.volume.value = String(volume); this.volume.style.setProperty('--range-fill', `${volume * 100}%`);
    this.volume.setAttribute('aria-valuetext', `${Math.round(volume * 100)}%`);
    this.mute.replaceChildren(playerIcon(volume ? Volume2 : VolumeX));
    this.mute.setAttribute('aria-label', volume ? 'Disattiva audio' : 'Attiva audio'); this.mute.title = volume ? 'Disattiva audio' : 'Attiva audio';
  }
  setTrack(song, title = song?.title, artist = song?.artist) {
    this.title.textContent = title || ''; this.title.title = title || '';
    this.artist.textContent = artist || ''; this.artist.title = artist || '';
    const cover = /^\/api\/covers\/[a-zA-Z0-9_-]+$/.test(song?.cover || '') ? song.cover : '/covers/fallback.svg';
    if (this.cover.getAttribute('src') !== cover) this.cover.src = cover;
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
    this.updatePlayback(); this.updateProgress();
  }
  preview(track, song) {
    // This URL comes only from the server's exact Deezer preview allowlist and stays transient.
    let url; try { url = new URL(track.preview); } catch { return; }
    if (url.protocol !== 'https:' || url.hostname !== 'cdnt-preview.dzcdn.net' || url.port || url.username || url.password) return;
    if (this.assetId) this.audio.pause();
    this.releaseTemporary();
    this.assetId = `preview-${track.id}`; this.setTrack(song, track.title, `Anteprima Deezer · ${track.artist || song.artist || ''}`);
    this.songId = song.id; this.kind = 'preview';
    this.audio.src = url.href; this.audio.load(); this.updatePlayback(); this.updateProgress(); this.show();
    this.label.hidden = true; this.error.textContent = '';
  }
  previewFile(file, song) {
    if (this.assetId) this.audio.pause();
    this.releaseTemporary(); this.temporaryUrl = URL.createObjectURL(file);
    this.assetId = 'temporary'; this.audio.src = this.temporaryUrl; this.audio.load(); this.error.textContent = '';
    this.songId = song.id; this.kind = 'temporary'; this.setTrack(song, file.name, song.artist); this.label.hidden = true; this.updatePlayback(); this.updateProgress(); this.show();
  }
  previewGenerated(resource, song) {
    if (!GeneratedAudioPreview.supported()) { resource.dispose(); throw new Error('Anteprima a flusso non supportata. Usa Chrome o Edge oppure scarica la base.'); }
    if (this.assetId) this.audio.pause();
    this.releaseTemporary();
    this.assetId = `generated-${resource.id}`; this.kind = 'generated'; this.songId = song.id;
    this.setTrack(song, song.title, `Base generata · anteprima temporanea · ${song.artist || ''}`);
    this.label.hidden = true; this.error.textContent = ''; this.show();
    const preview = new GeneratedAudioPreview(this.audio, resource, {
      onProgress: () => this.updateProgress(),
      onInvalidate: () => { if (this.generatedPreview === preview) this.reset(); },
      onError: error => { if (this.generatedPreview === preview) { this.reset(); this.error.textContent = error.message; this.show(); } },
    });
    this.generatedPreview = preview;
    this.updatePlayback(); this.updateProgress();
    // La pressione di Riproduci rimane un'azione distinta.
  }
  releaseTemporary() {
    const preview = this.generatedPreview; this.generatedPreview = null; preview?.dispose();
    if (this.temporaryUrl) { URL.revokeObjectURL(this.temporaryUrl); this.temporaryUrl = null; }
  }
  sync(song, role) {
    this.label.hidden = false; this.kind = 'song';
    const changed = song?.id !== this.songId; this.songId = song?.id;
    if (changed) this.setAsset(null);
    this.assets = song?.audio || {};
    const roles = ['original', 'instrumental'].filter(role => this.assets[role]);
    this.root.hidden = !roles.length; document.body.classList.toggle('has-audio-player', Boolean(roles.length));
    this.setTrack(song);
    const previous = this.select.value;
    if (this.roles !== roles.join(',')) {
      this.select.replaceChildren(...roles.map(role => { const option = document.createElement('option'); option.value = role; option.textContent = role === 'original' ? 'Con voce' : 'Base senza voce'; return option; }));
      this.roles = roles.join(',');
    }
    this.select.value = roles.includes(role) ? role : !changed && roles.includes(previous) ? previous : roles[0] || '';
    this.setAsset(this.assets[this.select.value]); this.updateProgress();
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
