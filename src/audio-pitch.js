import { isPitchSemitones } from './model.js';

const unavailable = () => new Error('Cambio di tonalità non disponibile in questo browser. Premi il numero del pitch per tornare a 0 e ascoltare l’originale.');
const superseded = () => new DOMException('Riproduzione cambiata.', 'AbortError');

export class AudioPitch {
  constructor(audio, onError = () => {}) {
    this.audio = audio; this.onError = onError; this.generation = 0; this.value = 0;
  }
  async initialize() {
    if (!globalThis.AudioContext || !globalThis.AudioWorkletNode) throw unavailable();
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: 'playback' });
      this.output = this.context.createGain(); this.output.gain.value = 0;
      this.output.connect(this.context.destination);
      this.source = this.context.createMediaElementSource(this.audio);
      this.source.connect(this.output);
    }
    const resumed = this.context.resume();
    this.loading ||= import('./audio-pitch-processor.js?worker&url').then(async ({ default: url }) => {
      await this.context.audioWorklet.addModule(url);
    }).catch(error => { this.loading = null; throw error; });
    await Promise.all([resumed, this.loading]);
  }
  stopProcessor() {
    if (!this.processor) return;
    this.processor.port.postMessage({ type: 'stop' });
    this.processor.port.onmessage = null;
    this.processor.port.close(); this.processor.disconnect(); this.processor = null; this.metrics = null;
  }
  async apply(value) {
    if (!isPitchSemitones(value)) throw new Error('Variazione di tonalità non valida.');
    this.value = value;
    const generation = ++this.generation;
    this.audio.playbackRate = 1; this.audio.preservesPitch = false;
    if (value) await this.initialize();
    else if (this.context) await this.context.resume();
    if (generation !== this.generation) throw superseded();
    if (!this.context) return;
    const context = this.context;
    if (value && this.processor) {
      this.processor.parameters.get('pitchSemitones').setTargetAtTime(value, context.currentTime, .008);
      this.output.gain.setTargetAtTime(1, context.currentTime, .005);
      return;
    }
    // Fade to silence before switching routes, never sum dry and delayed audio.
    this.output.gain.cancelScheduledValues(context.currentTime);
    this.output.gain.setTargetAtTime(0, context.currentTime, .003);
    await new Promise(resolve => setTimeout(resolve, 20));
    if (generation !== this.generation) throw superseded();
    this.source.disconnect(); this.stopProcessor();
    if (value) this.connectProcessor(value);
    else this.source.connect(this.output);
    this.output.gain.setTargetAtTime(1, context.currentTime, .005);
  }
  connectProcessor(value) {
    const processor = new AudioWorkletNode(this.context, 'vocalsheet-pitch', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      parameterData: { pitch: 1, pitchSemitones: value, playbackRate: 1 },
    });
    processor.onprocessorerror = () => {
      if (this.processor !== processor) return;
      this.reset(); this.audio.pause(); this.onError(unavailable());
    };
    this.processor = processor;
    // Consume telemetry as it arrives: an unstarted MessagePort would queue it forever.
    processor.port.onmessage = ({ data }) => { if (this.processor === processor) this.metrics = data; };
    this.source.connect(processor); processor.connect(this.output);
  }
  flush() {
    if (!this.processor) return;
    // Recreate only the processor, also discarding resampler interpolation history.
    this.source.disconnect(); this.stopProcessor(); this.connectProcessor(this.value);
  }
  pause() {
    if (!this.context) return;
    this.output.gain.cancelScheduledValues(this.context.currentTime); this.output.gain.value = 0;
    this.flush();
    void this.context.suspend().catch(() => {});
  }
  reset() {
    this.generation++; this.value = 0;
    if (!this.context) return;
    this.output.gain.cancelScheduledValues(this.context.currentTime); this.output.gain.value = 0;
    this.source.disconnect(); this.stopProcessor(); this.source.connect(this.output);
    void this.context.suspend().catch(() => {});
  }
  dispose() {
    this.reset();
    return this.context?.close().catch(() => {});
  }
}
