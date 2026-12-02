export class AudioEngine {
  constructor(initialVolume = 0.75) {
    this.ctx = null;
    this.masterGain = null;
    this.turbineOsc = null;
    this.turbineGain = null;
    this.bladeChopGain = null;
    this.bladeChopLfo = null;
    this.jetFilter = null;
    this.jetGain = null;
    this.noiseSource = null;
    this.musicNodes = null;
    this.volume = initialVolume;
    this.musicActive = false;
    this.paused = false;
    this.isJetMode = true;
    this.disposed = false;
  }

  setAircraftType(isJet) {
    this.isJetMode = Boolean(isJet);
  }

  init() {
    if (this.disposed || this.ctx) {
      if (this.ctx && this.ctx.state === 'suspended' && !this.paused) {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;

    this.ctx = new AudioContextCtor();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.paused ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Turboshaft / Jet turbine whine
    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'sawtooth';
    this.turbineOsc.frequency.value = 190;
    const tFilter = this.ctx.createBiquadFilter();
    tFilter.type = 'bandpass';
    tFilter.frequency.value = 920;
    tFilter.Q.value = 2.2;
    this.turbineGain = this.ctx.createGain();
    this.turbineGain.gain.value = 0.03;
    this.turbineOsc.connect(tFilter).connect(this.turbineGain).connect(this.masterGain);
    this.turbineOsc.start();

    // Shared white-noise buffer for rotor chop & jet afterburner rush
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    this.noiseSource = this.ctx.createBufferSource();
    this.noiseSource.buffer = noiseBuf;
    this.noiseSource.loop = true;

    // Helicopter rotor chop chain
    const lowFilter = this.ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.value = 160;
    const modNode = this.ctx.createGain();
    modNode.gain.value = 0.5;
    this.bladeChopLfo = this.ctx.createOscillator();
    this.bladeChopLfo.frequency.value = 14;
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.value = 0.48;
    this.bladeChopLfo.connect(lfoDepth).connect(modNode.gain);
    this.bladeChopGain = this.ctx.createGain();
    this.bladeChopGain.gain.value = 0.04;
    this.noiseSource
      .connect(lowFilter)
      .connect(modNode)
      .connect(this.bladeChopGain)
      .connect(this.masterGain);

    // High-speed jet airflow / afterburner roar chain
    this.jetFilter = this.ctx.createBiquadFilter();
    this.jetFilter.type = 'bandpass';
    this.jetFilter.frequency.value = 420;
    this.jetFilter.Q.value = 0.9;
    this.jetGain = this.ctx.createGain();
    this.jetGain.gain.value = 0.03;
    this.noiseSource.connect(this.jetFilter).connect(this.jetGain).connect(this.masterGain);

    this.noiseSource.start();
    this.bladeChopLfo.start();
  }

  updateEngineAudio(speedRatio = 0, isBoosting = false) {
    if (!this.ctx || this.paused) return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(2.0, Math.max(0, speedRatio));

    if (this.isJetMode) {
      this.turbineOsc.frequency.setTargetAtTime(240 + clamped * 130 + (isBoosting ? 110 : 0), now, 0.1);
      this.turbineGain.gain.setTargetAtTime(0.025 + clamped * 0.015 + (isBoosting ? 0.02 : 0), now, 0.1);
      this.bladeChopGain.gain.setTargetAtTime(0.012, now, 0.12);
      this.jetFilter.frequency.setTargetAtTime(380 + clamped * 520 + (isBoosting ? 650 : 0), now, 0.08);
      this.jetGain.gain.setTargetAtTime(0.035 + clamped * 0.045 + (isBoosting ? 0.095 : 0), now, 0.08);
    } else {
      this.turbineOsc.frequency.setTargetAtTime(175 + clamped * 80 + (isBoosting ? 65 : 0), now, 0.1);
      this.turbineGain.gain.setTargetAtTime(0.03 + clamped * 0.014, now, 0.1);
      this.bladeChopLfo.frequency.setTargetAtTime(13 + clamped * 6 + (isBoosting ? 4 : 0), now, 0.1);
      this.bladeChopGain.gain.setTargetAtTime(0.055 + clamped * 0.03 + (isBoosting ? 0.025 : 0), now, 0.1);
      this.jetFilter.frequency.setTargetAtTime(300 + clamped * 380, now, 0.1);
      this.jetGain.gain.setTargetAtTime(isBoosting ? 0.075 : 0.018 + clamped * 0.02, now, 0.1);
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.paused) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  setPaused(paused) {
    this.paused = paused;
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(paused ? 0 : this.volume, this.ctx.currentTime, 0.06);
  }

  playGun(gunType = 'rotary') {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();

      if (gunType === 'railgun') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1650, now);
        osc.frequency.exponentialRampToValueAtTime(120, now + 0.16);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.connect(g).connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.18);
      } else if (gunType === 'heavy') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.13);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g).connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (gunType === 'twin') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320 + Math.random() * 55, now);
        osc.frequency.exponentialRampToValueAtTime(78, now + 0.06);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(g).connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.07);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(225 + Math.random() * 45, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.075);
        g.gain.setValueAtTime(0.16, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.connect(g).connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.085);
      }
    } catch {
      // Ignore
    }
  }

  playSonicBoom() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.35);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.4);
    } catch {
      // Ignore
    }
  }

  playBarrelRoll() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.32);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.35);
    } catch {
      // Ignore
    }
  }

  playEmpBlast() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc1 = this.ctx.createOscillator();
      const g1 = this.ctx.createGain();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(860, now);
      osc1.frequency.exponentialRampToValueAtTime(42, now + 0.65);
      g1.gain.setValueAtTime(0.32, now);
      g1.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
      osc1.connect(g1).connect(this.masterGain);
      osc1.start(now);
      osc1.stop(now + 0.7);

      const osc2 = this.ctx.createOscillator();
      const g2 = this.ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(120, now);
      osc2.frequency.exponentialRampToValueAtTime(24, now + 0.55);
      g2.gain.setValueAtTime(0.38, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      osc2.connect(g2).connect(this.masterGain);
      osc2.start(now);
      osc2.stop(now + 0.6);
    } catch {
      // Ignore
    }
  }

  playRwrWarning() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      [0, 0.11].forEach((offset) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1760, now + offset);
        g.gain.setValueAtTime(0.075, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.065);
        osc.connect(g).connect(this.masterGain);
        osc.start(now + offset);
        osc.stop(now + offset + 0.07);
      });
    } catch {
      // Ignore
    }
  }

  playLowHpAlarm() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(520, now + 0.1);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch {
      // Ignore
    }
  }

  playJetFlyby() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.45);
      g.gain.setValueAtTime(0.01, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.48);
    } catch {
      // Ignore
    }
  }

  playRocket() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(155, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.26);
    } catch {
      // Ignore
    }
  }

  playMissile() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.42);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.45);
    } catch {
      // Ignore
    }
  }

  playFlare() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(560, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch {
      // Ignore
    }
  }

  playHitMarker(isKill = false) {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isKill ? 1080 : 1540, now);
      if (isKill) osc.frequency.exponentialRampToValueAtTime(1780, now + 0.09);
      g.gain.setValueAtTime(isKill ? 0.17 : 0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (isKill ? 0.13 : 0.045));
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + (isKill ? 0.14 : 0.05));
    } catch {
      // Ignore
    }
  }

  playLockTone() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, now);
      g.gain.setValueAtTime(0.055, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.065);
    } catch {
      // Ignore
    }
  }

  playPickup() {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      [587.33, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.05);
        g.gain.setValueAtTime(0.15, now + idx * 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.14);
        osc.connect(g).connect(this.masterGain);
        osc.start(now + idx * 0.05);
        osc.stop(now + idx * 0.05 + 0.15);
      });
    } catch {
      // Ignore
    }
  }

  playExplosion(intensity = 1.0) {
    if (!this.ctx || this.paused) return;
    try {
      const now = this.ctx.currentTime;
      const dur = Math.min(1.5, 0.4 * intensity);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(Math.min(190, 98 * intensity), now);
      osc.frequency.exponentialRampToValueAtTime(20, now + dur);
      g.gain.setValueAtTime(Math.min(0.48, 0.3 * intensity), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // Ignore
    }
  }

  setMusic(enabled) {
    this.musicActive = enabled;
    if (enabled) this.startMusic();
    else this.stopMusic();
  }

  startMusic() {
    if (!this.ctx) this.init();
    if (!this.ctx || this.disposed) return;
    this.stopMusic();
    this.musicActive = true;

    const bpm = 138;
    const stepMs = (60 / bpm / 2) * 1000;
    const musicBus = this.ctx.createGain();
    musicBus.gain.value = 0.15;
    musicBus.connect(this.masterGain);

    const bassO = this.ctx.createOscillator();
    bassO.type = 'sawtooth';
    bassO.frequency.value = 55;
    const bassF = this.ctx.createBiquadFilter();
    bassF.type = 'lowpass';
    bassF.frequency.value = 240;
    const bassG = this.ctx.createGain();
    bassG.gain.value = 0.45;
    bassO.connect(bassF).connect(bassG).connect(musicBus);
    bassO.start();

    const leadO = this.ctx.createOscillator();
    leadO.type = 'square';
    leadO.frequency.value = 220;
    const leadF = this.ctx.createBiquadFilter();
    leadF.type = 'lowpass';
    leadF.frequency.value = 1100;
    const leadG = this.ctx.createGain();
    leadG.gain.value = 0.085;
    leadO.connect(leadF).connect(leadG).connect(musicBus);
    leadO.start();

    const bassLine = [55, 55, 65.41, 55, 73.42, 65.41, 61.74, 55];
    const arpLine = [220, 261.63, 329.63, 293.66, 220, 329.63, 392.0, 329.63];
    let step = 0;

    const interval = window.setInterval(() => {
      if (!this.musicActive || !this.ctx || this.disposed) {
        window.clearInterval(interval);
        return;
      }
      const now = this.ctx.currentTime;
      bassO.frequency.setTargetAtTime(bassLine[step % bassLine.length], now, 0.015);
      leadO.frequency.setTargetAtTime(arpLine[step % arpLine.length], now, 0.015);

      // Driving synth kick pulse on every downbeat
      if (step % 2 === 0 && !this.paused) {
        try {
          const kick = this.ctx.createOscillator();
          const kg = this.ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(125, now);
          kick.frequency.exponentialRampToValueAtTime(34, now + 0.12);
          kg.gain.setValueAtTime(0.45, now);
          kg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
          kick.connect(kg).connect(musicBus);
          kick.start(now);
          kick.stop(now + 0.14);
        } catch {
          // Ignore
        }
      }
      step++;
    }, stepMs);

    this.musicNodes = { musicBus, bassO, leadO, interval };
  }

  stopMusic() {
    if (!this.musicNodes) return;
    try {
      window.clearInterval(this.musicNodes.interval);
      this.musicNodes.bassO.stop();
      this.musicNodes.leadO.stop();
      this.musicNodes.musicBus.disconnect();
    } catch {
      // Ignore
    }
    this.musicNodes = null;
  }

  dispose() {
    this.disposed = true;
    this.stopMusic();
    try {
      if (this.turbineOsc) this.turbineOsc.stop();
      if (this.noiseSource) this.noiseSource.stop();
      if (this.bladeChopLfo) this.bladeChopLfo.stop();
      if (this.ctx && this.ctx.state !== 'closed') {
        this.ctx.close().catch(() => {});
      }
    } catch {
      // Ignore
    }
    this.ctx = null;
  }
}
