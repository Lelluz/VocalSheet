import { coverSymbol, failCover } from './cover.js';
import { createElement, Play, Pause, Volume2, VolumeX, X, ChevronDown, Mic2, Music2 } from 'lucide';
import { GeneratedAudioPreview } from './audio-generated-preview.js';
import { IndexedMp3 } from './audio-mp3.js';
import { AudioPitch } from './audio-pitch.js';
import { formatDuration, pitchOffset } from './model.js';
import { loadingWave } from './loading.js';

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
  constructor(document, { api, onError } = {}) {
    this.api = api;
    this.root = document.createElement('section'); this.root.className = 'audio-player'; this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Lettore audio');
    this.audio = document.createElement('audio'); this.audio.preload = 'none'; this.audio.hidden = true;
    this.audio.crossOrigin = 'anonymous';
    this.pitch = new AudioPitch(this.audio, error => { this.error.textContent = error.message; });
    this.playGeneration = 0; this.pitchValue = 0; this.savedPitch = 0;
    this.toggle = document.createElement('button'); this.toggle.className = 'audio-player-toggle'; this.toggle.type = 'button';
    this.toggle.addEventListener('click', () => this.togglePlayback());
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
    this.coverFrame = document.createElement('span'); this.coverFrame.className = 'audio-player-cover cover-placeholder'; this.coverFrame.innerHTML = coverSymbol;
    this.cover = document.createElement('img'); this.cover.alt = ''; this.coverFrame.append(this.cover);
    this.cover.addEventListener('error', () => { failCover(this.cover); });
    this.title = document.createElement('strong'); this.artist = document.createElement('span');
    const copy = document.createElement('div'); copy.className = 'audio-player-copy'; copy.append(this.title, this.artist);
    const track = document.createElement('div'); track.className = 'audio-player-track'; track.append(this.coverFrame, copy);
    this.label = document.createElement('label'); this.label.className = 'audio-player-version';
    this.select = document.createElement('select'); this.select.setAttribute('aria-label', 'Versione audio');
    this.versionIcon = document.createElement('span'); this.versionIcon.className = 'audio-player-version-icon';
    this.label.append(this.versionIcon, this.select, playerIcon(ChevronDown));
    this.error = document.createElement('span'); this.error.setAttribute('role', 'alert');
    this.pitchControls = document.createElement('div'); this.pitchControls.className = 'audio-player-pitch';
    const button = (label, text, action) => {
      const node = document.createElement('button'); node.type = 'button'; node.textContent = text;
      node.setAttribute('aria-label', label); node.addEventListener('click', action); return node;
    };
    this.pitchDown = button('Abbassa di un semitono', '−', () => this.changePitch(this.pitchValue - 1));
    this.pitchUp = button('Alza di un semitono', '+', () => this.changePitch(this.pitchValue + 1));
    this.pitchLabel = document.createElement('output'); this.pitchLabel.setAttribute('aria-live', 'polite');
    this.pitchOriginal = button('Ripristina originale', '', () => this.changePitch(0));
    this.pitchOriginal.className = 'audio-player-pitch-value'; this.pitchOriginal.append(this.pitchLabel);
    this.pitchHeading = button('Impostazioni brano nella scaletta', 'PITCH', () => this.onOpenSetlistSettings?.(this.songId, this.setlistId));
    this.pitchHeading.className = 'audio-player-pitch-heading';
    this.pitchStatus = document.createElement('span'); this.pitchStatus.className = 'visually-hidden'; this.pitchStatus.setAttribute('role', 'status');
    this.pitchControls.setAttribute('role', 'group'); this.pitchControls.setAttribute('aria-label', 'Tonalità audio in semitoni');
    this.pitchControls.append(this.pitchHeading, this.pitchDown, this.pitchOriginal, this.pitchUp, this.pitchStatus);
    this.updatePitch();
    const close = document.createElement('button'); close.type = 'button'; close.className = 'icon-button audio-player-close'; close.append(playerIcon(X)); close.setAttribute('aria-label', 'Chiudi player'); close.title = 'Chiudi player';
    close.addEventListener('click', () => { const id = this.songId; this.reset(); this.onClose?.(id); });
    const controls = document.createElement('div'); controls.className = 'audio-player-controls'; controls.append(this.label, this.pitchControls);
    this.root.append(this.toggle, timeline, volume, track, controls, close, this.error, this.audio); document.body.append(this.root);
    this.select.addEventListener('change', () => { this.switchVersion(); this.updateVersion(); });
    for (const event of ['play', 'playing', 'waiting', 'pause', 'ended', 'emptied']) this.audio.addEventListener(event, () => this.updatePlayback());
    for (const event of ['timeupdate', 'durationchange', 'loadedmetadata', 'emptied']) this.audio.addEventListener(event, () => this.updateProgress());
    this.audio.addEventListener('volumechange', () => this.updateVolume());
    this.audio.addEventListener('pause', () => { if (this.audio.paused && !this.starting) this.pitch.pause(); });
    for (const event of ['seeking', 'seeked', 'waiting', 'ended']) this.audio.addEventListener(event, () => this.pitch.flush());
    document.defaultView.addEventListener('pagehide', event => { this.reset(); if (!event.persisted) void this.pitch.dispose(); });
    this.updatePlayback(); this.updateProgress(); this.updateVolume();
    this.audio.addEventListener('error', () => { this.cancelVersionSwitch(); this.starting = false; this.updatePlayback(); this.error.textContent = 'Audio non disponibile: controlla formato, connessione e accesso allo studio.'; onError?.(); });
    const measureHeight = () => {
      document.documentElement.style.setProperty('--audio-player-height', `${this.root.hidden ? 0 : this.root.getBoundingClientRect().height}px`);
    };
    this.observer = new ResizeObserver(measureHeight);
    document.defaultView.addEventListener('resize', measureHeight);
    this.observer.observe(this.root);
  }
  togglePlayback() {
    if (this.starting) { this.playGeneration++; if (this.versionSwitch) this.versionSwitch.resume = false; this.starting = false; this.pitch.reset(); this.updatePlayback(); }
    else if (this.audio.paused) return this.play();
    else this.audio.pause();
  }
  get playbackLabel() {
    return this.starting ? 'Annulla avvio' : this.audio.paused ? 'Riproduci' : 'Pausa';
  }
  isPlayingSong(id, setlistId, role) {
    return this.kind === 'song' && this.songId === id && this.setlistId === setlistId
      && (!role || this.select.value === role) && (this.starting || !this.audio.paused);
  }
  updatePlayback() {
    const label = this.playbackLabel;
    const buffering = !this.audio.paused && !this.audio.error && this.audio.readyState < this.audio.HAVE_FUTURE_DATA;
    if (this.starting || buffering) {
      if (!this.toggle.querySelector('.loading-wave')) this.toggle.innerHTML = loadingWave;
    } else this.toggle.replaceChildren(playerIcon(this.audio.paused ? Play : Pause));
    this.toggle.setAttribute('aria-label', label); this.toggle.title = label;
    this.onPlaybackChange?.();
  }
  get trackDuration() {
    // A browser can estimate an unindexed VBR MP3 from just its first frames.
    const asset = this.kind === 'song' && this.assets?.[this.select.value];
    return asset && asset.id === this.assetId ? asset.duration : this.audio.duration;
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
    const seconds = this.trackDuration;
    const duration = Number.isFinite(seconds) ? seconds : 0;
    const position = this.audio.ended ? duration : Math.min(this.audio.currentTime, duration);
    this.seek.disabled = !duration || !Number.isFinite(this.audio.duration);
    this.seek.max = String(duration); this.seek.value = String(position);
    this.seek.style.setProperty('--range-fill', `${duration ? position / duration * 100 : 0}%`);
    const total = this.kind === 'song' ? formatDuration(duration) : timeLabel(duration);
    this.position.textContent = position === duration ? total : timeLabel(position);
    this.duration.textContent = duration ? total : '—:——';
    this.seek.setAttribute('aria-valuetext', `${this.position.textContent} di ${total}`);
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
    const cover = /^\/api\/covers\/[a-zA-Z0-9_-]+$/.test(song?.cover || '') ? song.cover : '';
    if (cover) { if (this.cover.getAttribute('src') !== cover) this.cover.src = cover; this.coverFrame.append(this.cover); }
    else { this.cover.removeAttribute('src'); this.cover.remove(); }
  }
  setAsset(asset) {
    const id = asset?.id || '';
    if (id === this.assetId) return;
    this.cancelVersionSwitch();
    const hadSource = Boolean(this.assetId);
    if (hadSource) this.audio.pause();
    this.playGeneration++; this.starting = false; this.pitch.reset();
    this.releaseTemporary();
    this.assetId = id; this.error.textContent = '';
    this.audio.removeAttribute('src');
    if (id && asset.mime === 'audio/mpeg' && this.api && IndexedMp3.supported()) {
      this.mp3 = new IndexedMp3(this.audio, asset, this.api, () => {
        this.reset();
        this.error.textContent = 'Impossibile leggere il file MP3. Riapri il brano per riprovare.';
        this.show();
      });
    } else if (id) this.audio.src = `/api/audio/${encodeURIComponent(id)}`;
    // Ordinary source changes stay paused; only the version selector transfers playback.
    if (id || hadSource) this.audio.load();
    this.updatePlayback(); this.updateProgress();
  }
  cancelVersionSwitch() {
    if (this.versionSwitch) this.audio.removeEventListener('loadedmetadata', this.versionSwitch.ready);
    this.versionSwitch = null;
  }
  switchVersion() {
    const asset = this.assets[this.select.value];
    if (!asset || asset.id === this.assetId && !this.convertPosition) return;
    let time = this.versionSwitch?.time ?? this.audio.currentTime;
    let resume = this.versionSwitch?.resume ?? (this.starting || !this.audio.paused && !this.audio.ended);
    if (this.convertPosition) {
      const converted = this.convertPosition(this.select.value, time * 1000);
      if (converted === null) resume = false;
      time = (converted ?? 0) / 1000;
      if (asset.id === this.assetId) {
        if (this.starting) this.togglePlayback();
        this.cancelVersionSwitch();
        if (!resume) this.audio.pause();
        this.audio.currentTime = time;
        if (resume && this.audio.paused) void this.play();
        return;
      }
    }
    this.setAsset(asset);
    const pending = { time, resume, ready: () => {
      if (this.versionSwitch !== pending) return;
      this.cancelVersionSwitch();
      const duration = this.trackDuration;
      this.audio.currentTime = Number.isFinite(duration) ? Math.min(pending.time, duration) : pending.time;
      this.starting = false; this.updatePlayback(); this.updateProgress();
      // A shorter version stays at its end instead of restarting from zero.
      if (pending.resume && (!Number.isFinite(duration) || pending.time < duration)) void this.play();
    } };
    this.versionSwitch = pending;
    this.audio.addEventListener('loadedmetadata', pending.ready);
    this.starting = resume; this.updatePlayback();
  }
  preview(track, song) {
    // This URL comes only from the server's exact Deezer preview allowlist and stays transient.
    let url; try { url = new URL(track.preview); } catch { return; }
    if (url.protocol !== 'https:' || url.hostname !== 'cdnt-preview.dzcdn.net' || url.port || url.username || url.password) return;
    if (this.assetId) this.audio.pause();
    this.setContext(song, null, 'preview', true);
    this.releaseTemporary();
    this.assetId = `preview-${track.id}`; this.setTrack(song, track.title, `Anteprima Deezer · ${track.artist || song.artist || ''}`);
    this.songId = song.id; this.kind = 'preview';
    this.audio.src = url.href; this.audio.load(); this.updatePlayback(); this.updateProgress(); this.show();
    this.label.hidden = true; this.error.textContent = '';
  }
  previewFile(file, song) {
    if (this.assetId) this.audio.pause();
    this.setContext(song, null, 'temporary', true);
    this.releaseTemporary(); this.temporaryUrl = URL.createObjectURL(file);
    this.assetId = 'temporary'; this.audio.src = this.temporaryUrl; this.audio.load(); this.error.textContent = '';
    this.songId = song.id; this.kind = 'temporary'; this.setTrack(song, file.name, song.artist); this.label.hidden = true; this.updatePlayback(); this.updateProgress(); this.show();
  }
  previewGenerated(resource, song) {
    if (!GeneratedAudioPreview.supported()) { resource.dispose(); throw new Error('Anteprima a flusso non supportata. Usa Chrome o Edge oppure scarica la base.'); }
    if (this.assetId) this.audio.pause();
    this.setContext(song, null, 'generated', true);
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
    this.mp3?.dispose(); this.mp3 = null;
    const preview = this.generatedPreview; this.generatedPreview = null; preview?.dispose();
    if (this.temporaryUrl) { URL.revokeObjectURL(this.temporaryUrl); this.temporaryUrl = null; }
  }
  sync(song, role, context) {
    if (context !== undefined || song?.id !== this.songId || this.kind !== 'song') this.setContext(song, context, 'song');
    this.label.hidden = false; this.kind = 'song';
    const changed = song?.id !== this.songId; this.songId = song?.id;
    if (changed) this.setAsset(null);
    this.assets = song?.audio || {};
    const roles = ['original', 'instrumental'].filter(role => this.assets[role]);
    if (!roles.length) { this.setAsset(null); this.hide(); return; }
    this.show();
    this.setTrack(song);
    const previous = this.select.value;
    if (this.roles !== roles.join(',')) {
      this.select.replaceChildren(...roles.map(role => { const option = document.createElement('option'); option.value = role; option.textContent = role === 'original' ? 'Con voce' : 'Base senza voce'; return option; }));
      this.roles = roles.join(',');
    }
    this.select.value = roles.includes(role) ? role : !changed && roles.includes(previous) ? previous : roles[0] || '';
    this.setAsset(this.assets[this.select.value]); this.updateVersion(); this.updateProgress();
  }
  updateVersion() {
    const original = this.select.value === 'original';
    this.versionIcon.replaceChildren(playerIcon(original ? Mic2 : Music2));
    this.label.title = `${original ? 'Con voce' : 'Base senza voce'} · Cambia versione audio`;
  }
  setVisible(visible) {
    if (visible === this.visible) return;
    this.visible = visible;
    const view = this.root.ownerDocument.defaultView;
    const current = this.visibilityAnimation ? view.getComputedStyle(this.root) : null;
    const from = current ? { transform: current.transform, opacity: current.opacity }
      : visible ? { transform: 'translateY(100%)', opacity: 0 } : { transform: 'translateY(0)', opacity: 1 };
    this.visibilityAnimation?.cancel(); this.visibilityAnimation = null;
    this.root.inert = !visible;
    if (visible) { this.root.hidden = false; this.root.ownerDocument.body.classList.add('has-audio-player'); }
    const finish = () => {
      this.root.hidden = !visible;
      this.root.ownerDocument.body.classList.toggle('has-audio-player', visible);
    };
    if (!this.root.animate || view.matchMedia('(prefers-reduced-motion: reduce)').matches || this.root.hidden) { finish(); return; }
    const animation = this.root.animate([from, visible ? { transform: 'translateY(0)', opacity: 1 } : { transform: 'translateY(100%)', opacity: 0 }], {
      duration: visible ? 320 : 240, easing: visible ? 'cubic-bezier(.22, 1, .36, 1)' : 'cubic-bezier(.4, 0, 1, 1)', fill: 'both',
    });
    this.visibilityAnimation = animation;
    animation.finished.then(() => {
      if (this.visibilityAnimation !== animation) return;
      finish(); this.visibilityAnimation = null; animation.cancel();
    }).catch(() => {});
  }
  show() { this.setVisible(true); }
  hide() { this.setVisible(false); }
  async play() {
    this.show();
    if (this.versionSwitch) { this.versionSwitch.resume = true; this.starting = true; this.updatePlayback(); return; }
    const generation = ++this.playGeneration;
    this.starting = true; this.updatePlayback();
    this.error.textContent = '';
    try {
      await this.pitch.apply(this.pitchValue);
      if (generation !== this.playGeneration) return;
      await this.audio.play();
    } catch (error) {
      if (generation !== this.playGeneration || error.name === 'AbortError') return;
      this.audio.pause();
      this.error.textContent = this.pitchValue ? 'Impossibile applicare la tonalità richiesta. Premi il numero del pitch per tornare a 0 e ascoltare l’originale.' : 'Impossibile avviare l’audio. Verifica formato, connessione e accesso oppure usa Riproduci.';
    } finally {
      if (generation === this.playGeneration) { this.starting = false; this.updatePlayback(); }
    }
  }
  playSong(song, role, context = null) { this.sync(song, role, context); return this.play(); }
  setContext(song, context, kind, force = false) {
    const key = song ? `${kind}/${song.id}/${context?.id || ''}` : '';
    if (key === this.contextKey && !force) return;
    this.cancelVersionSwitch();
    if (this.assetId) this.audio.pause();
    this.playGeneration++; this.starting = false;
    this.pitch.reset(); this.contextKey = key;
    this.setlistId = context?.id || null; this.setlistName = context?.name || '';
    this.pitchValue = context?.pitch || 0; this.savedPitch = this.pitchValue;
    this.updatePitch();
  }
  updatePitch() {
    const value = this.pitchValue > 0 ? `+${this.pitchValue}` : this.pitchValue < 0 ? `−${Math.abs(this.pitchValue)}` : '0';
    this.pitchLabel.textContent = value;
    this.pitchLabel.setAttribute('aria-label', `${value} semitoni`);
    this.pitchDown.disabled = this.pitchValue <= -12; this.pitchUp.disabled = this.pitchValue >= 12;
    this.pitchOriginal.disabled = this.pitchValue === 0;
    this.pitchOriginal.title = `${value} semitoni · Premi per ripristinare l’originale`;
    this.pitchHeading.disabled = !this.setlistId;
    this.pitchControls.classList.toggle('is-modified', Boolean(this.setlistId && this.pitchValue !== this.savedPitch));
    const saved = this.savedPitch > 0 ? `+${this.savedPitch}` : String(this.savedPitch);
    this.pitchStatus.textContent = this.setlistId
      ? `${this.setlistName} · Confermato: ${saved} semitoni${this.pitchValue !== this.savedPitch ? ' · prova non salvata' : ''}`
      : 'Prova temporanea';
    this.pitchHeading.title = `${this.pitchStatus.textContent}${this.setlistId ? ' · Apri le impostazioni nella scaletta per salvare' : ' · Variazione in semitoni'}`;
  }
  async changePitch(value) {
    if (!Number.isInteger(value) || value < -12 || value > 12) return;
    this.pitchValue = value; this.updatePitch(); this.onPitchChange?.(value);
    const generation = ++this.playGeneration;
    this.starting = Boolean(this.versionSwitch?.resume); this.updatePlayback();
    this.error.textContent = '';
    // Creating/resuming Web Audio belongs to Riproduci, including while paused.
    if (this.audio.paused) return;
    try { await this.pitch.apply(value); }
    catch (error) {
      if (generation !== this.playGeneration || error.name === 'AbortError') return;
      this.audio.pause(); this.error.textContent = error.message;
    }
  }
  refresh(songs, setlists = [], confirmed = setlists) {
    if (!this.songId) return;
    const song = songs.find(item => item.id === this.songId);
    if (!song || this.kind === 'song' && song.audio?.[this.select.value]?.id !== this.assetId) return this.reset();
    if (this.setlistId) {
      const set = setlists.find(item => item.id === this.setlistId && item.songIds.includes(this.songId));
      if (!set) return this.reset();
      this.setlistName = set.name;
      const saved = pitchOffset(confirmed.find(item => item.id === this.setlistId), this.songId);
      this.savedPitch = saved;
      this.updatePitch();
    }
    if (this.kind === 'song') this.sync(song);
  }
  reset() { this.sync(null); this.setContext(null, null, ''); this.kind = ''; this.releaseTemporary(); }
}
