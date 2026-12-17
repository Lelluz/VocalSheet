import { SoundTouchProcessorBase, STANDARD_PARAMETER_DESCRIPTORS } from '@soundtouchjs/worklet-base';

// Same streaming DSP as SoundTouchNode 2.1.1, with an explicit lifecycle.
// A disconnected upstream processor always returns true and cannot be stopped.
class VocalSheetPitchProcessor extends SoundTouchProcessorBase {
  static get parameterDescriptors() { return STANDARD_PARAMETER_DESCRIPTORS; }
  constructor() {
    super('[VocalSheetPitch]', { sampleRate, sampleBufferType: 'circular' });
    this.stopped = false; this.missingFrames = 0;
    this.port.onmessage = ({ data }) => {
      if (data.type === 'stop') { this._pipe.clear(); this.stopped = true; this.port.close(); }
      if (data.type === 'reset') this._pipe.clear();
    };
  }
  process(inputs, outputs, parameters) {
    if (this.stopped) return false;
    return super.process(inputs, outputs, parameters);
  }
  onProcessComplete(result) {
    this.missingFrames += result.frameCount - result.toExtract;
    const started = result.toExtract && this.startupFrames === undefined;
    if (started) this.startupFrames = this.missingFrames;
    if (!started && this._blockCount % 100 !== 0) return;
    const buffers = [...new Set([this._pipe.inputBuffer, this._pipe.outputBuffer,
      this._pipe.transposer.inputBuffer, this._pipe.transposer.outputBuffer,
      this._pipe.stretch.inputBuffer, this._pipe.stretch.outputBuffer])];
    this.port.postMessage({
      type: 'metrics', framesBuffered: result.available, underrunCount: this._underrunCount,
      missingFrames: this.missingFrames, startupFrames: this.startupFrames,
      blockCount: this._blockCount, outputRms: result.outputRms, outputPeak: result.outputPeak,
      queuedFrames: buffers.reduce((total, buffer) => total + buffer.frameCount, 0),
      capacityFrames: buffers.reduce((total, buffer) => total + buffer.capacityFrames, 0),
    });
  }
}

registerProcessor('vocalsheet-pitch', VocalSheetPitchProcessor);
