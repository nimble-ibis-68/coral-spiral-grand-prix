// Tiny WebAudio synth: engine hum, item jingles, drift hiss and fanfare.
// No audio files — every sound is an oscillator or filtered noise burst.

export class SoundBox {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = 0;
    this.noteIndex = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  tone(freq, duration, type = 'square', volume = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  noise(duration, volume = 0.12, filterFreq = 1200, delay = 0) {
    if (!this.ctx || this.muted) return;
    const start = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(start);
  }

  startEngine() {
    this.ensure();
    if (!this.ctx || this.engineOsc) return;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 70;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(filter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  updateEngine(speedRatio, drifting, racing) {
    if (!this.ctx || !this.engineOsc) return;
    const target = this.muted || !racing ? 0 : 0.028 + speedRatio * 0.045;
    this.engineGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    this.engineOsc.frequency.setTargetAtTime(65 + speedRatio * 165 + (drifting ? 22 : 0), this.ctx.currentTime, 0.06);
  }

  countdown(final) {
    this.tone(final ? 880 : 440, final ? 0.5 : 0.22, 'square', 0.2);
    if (final) this.tone(1320, 0.5, 'square', 0.12, null, 0.05);
  }

  pickup() {
    [660, 880, 1180].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.18, null, i * 0.07));
  }

  boost() {
    this.noise(0.55, 0.16, 900);
    this.tone(220, 0.55, 'sawtooth', 0.1, 880);
  }

  shield() {
    this.tone(520, 0.35, 'sine', 0.2, 1040);
  }

  launch() {
    this.tone(900, 0.4, 'sawtooth', 0.12, 240);
    this.noise(0.3, 0.08, 2400);
  }

  spin() {
    this.tone(700, 0.7, 'square', 0.14, 140);
    this.noise(0.5, 0.1, 700);
  }

  bump() {
    this.noise(0.16, 0.18, 300);
    this.tone(120, 0.16, 'sine', 0.2, 60);
  }

  driftTick(tier) {
    this.noise(0.09, 0.035 + tier * 0.02, 2600 + tier * 700);
  }

  lap(finalLap) {
    const notes = finalLap ? [784, 988, 1175, 1568] : [659, 880, 1047];
    notes.forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.18, null, i * 0.11));
  }

  fanfare() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
      this.tone(f, 0.34, 'triangle', 0.2, null, i * 0.16));
  }

  // A lazy island marimba loop while racing: pentatonic plucks over a soft bass.
  updateMusic(dt, racing) {
    if (!this.ctx || this.muted || !racing) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.42;
    const scale = [523, 587, 659, 784, 880, 1047, 880, 784];
    const pattern = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 7, 5, 4, 2, 1];
    const note = scale[pattern[this.noteIndex % pattern.length] % scale.length];
    this.tone(note, 0.3, 'triangle', 0.055);
    if (this.noteIndex % 4 === 0) this.tone(131, 0.8, 'sine', 0.09);
    if (this.noteIndex % 8 === 4) this.tone(196, 0.8, 'sine', 0.07);
    this.noteIndex++;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
