// ============================================================================
// TRIGGER BLAST — COMMERCIAL ARCADE WEBAUDIO SYNTHESIZER & SPY GROOVE ENGINE
// 100% Procedural Zero-Copyright Sound Synthesizer (YT Playables SDK Compliant)
// Features: Layered Gunshots + Brass Shell Clink, Spy/Western Ricochets,
// Multi-Band TNT Explosions, Sequential Star-Pop Glockenspiel Chimes,
// Gold Coin Clinks, 112-BPM Procedural Spy Bass Groove, & Live PCM Telemetry.
// ============================================================================

const SPY_BASS_STEPS = [
  // Bar 1: Classic sneaky minor-blues spy walk (E2 -> G2 -> A2 -> Bb2 -> B2)
  { freq: 82.41, dur: 0.21, accent: 1.0 },
  { freq: 0, dur: 0, accent: 0 },
  { freq: 82.41, dur: 0.16, accent: 0.84 },
  { freq: 98.0, dur: 0.2, accent: 0.92 },
  { freq: 110.0, dur: 0.21, accent: 0.96 },
  { freq: 116.54, dur: 0.18, accent: 0.9 },
  { freq: 123.47, dur: 0.24, accent: 1.0 },
  { freq: 0, dur: 0, accent: 0 },
  // Bar 2: Descending spy turnaround (E2 -> B2 -> Bb2 -> A2 -> G2 -> D2 -> G2)
  { freq: 82.41, dur: 0.21, accent: 1.0 },
  { freq: 0, dur: 0, accent: 0 },
  { freq: 123.47, dur: 0.17, accent: 0.88 },
  { freq: 116.54, dur: 0.18, accent: 0.9 },
  { freq: 110.0, dur: 0.2, accent: 0.94 },
  { freq: 98.0, dur: 0.18, accent: 0.88 },
  { freq: 73.42, dur: 0.18, accent: 0.86 },
  { freq: 98.0, dur: 0.19, accent: 0.92 },
];

export class BallisticSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.noiseBuffer = null;
    this._pcmBuf = null;

    this.ytAudioEnabled = true;
    this.userSoundEnabled = true;
    this.bgmEnabled = true;
    this.hapticsEnabled = false;
    this.isPaused = false;
    this._masterLevel = 0.86;
    this._unlocked = false;

    this.soundsPlayed = 0;
    this.maxPeakRecorded = 0;
    this.peakHistory = [];
    this.lastError = null;
    this._lastAimTickMs = 0;

    // Procedural Spy-Action Background Groove (112 BPM lookahead scheduler)
    this._bgmTimer = null;
    this._bgmBus = null;
    this._bgmActive = false;
    this._bgmNextNoteTime = 0;
    this._bgmStep = 0;
  }

  isEffectiveAudioOn() {
    return Boolean(this.ytAudioEnabled && this.userSoundEnabled && !this.isPaused);
  }

  _ensureContext() {
    if (this.ctx && this.ctx.state !== 'closed') return true;
    if (typeof window === 'undefined') return false;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      this.lastError = 'WebAudio API not supported';
      return false;
    }

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      const initGain = this.isEffectiveAudioOn() ? this._masterLevel : 0;
      master.gain.value = initGain;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      this._pcmBuf = new Float32Array(analyser.fftSize);

      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 12;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.16;
        master.connect(comp);
        comp.connect(analyser);
      } else {
        master.connect(analyser);
      }
      analyser.connect(ctx.destination);

      const sr = ctx.sampleRate || 44100;
      const nBuf = ctx.createBuffer(1, Math.floor(sr * 1.0), sr);
      const ch = nBuf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) {
        ch[i] = Math.random() * 2 - 1;
      }

      this.ctx = ctx;
      this.masterGain = master;
      this.analyser = analyser;
      this.noiseBuffer = nBuf;
      this.lastError = null;
      return true;
    } catch (err) {
      this.lastError = err?.message || String(err);
      return false;
    }
  }

  /**
   * Must be called on user activation events (pointerup, touchend, mouseup, click, keydown, pointerdown).
   * Safely creates & resumes AudioContext across Desktop Chrome, Android Chrome, and iOS Safari,
   * and starts the subtle Spy-Action BGM groove once unlocked.
   */
  unlock() {
    if (!this._ensureContext()) return false;

    if (!this.isEffectiveAudioOn()) {
      this._muteAndSuspend();
      return false;
    }

    try {
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
        const p = this.ctx.resume();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            this._unlocked = true;
            if (this.isEffectiveAudioOn()) {
              this._restoreGain();
              if (this.bgmEnabled) this.startBgm();
            } else {
              this._muteAndSuspend();
            }
          }).catch(() => {});
        }
      }

      // Play 1-sample silent buffer to unlock iOS WebKit audio channel
      if (!this._unlocked && this.ctx.state !== 'closed') {
        const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate || 44100);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.masterGain);
        src.start(0);
      }

      if (this.ctx.state === 'running') {
        this._unlocked = true;
      }

      this._restoreGain();
      if (this._unlocked && this.ctx.state === 'running' && this.bgmEnabled && this.isEffectiveAudioOn()) {
        this.startBgm();
      }
      return true;
    } catch (err) {
      this.lastError = err?.message || String(err);
      return false;
    }
  }

  _muteAndSuspend() {
    this.stopBgm();
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime || 0;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(0, now);
      this.masterGain.gain.value = 0;
    } catch {}
    try {
      if (this.ctx.state === 'running') {
        Promise.resolve(this.ctx.suspend()).catch(() => {});
      }
    } catch {}
  }

  _restoreGain() {
    if (!this.ctx || !this.masterGain) return;
    try {
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
        Promise.resolve(this.ctx.resume())
          .then(() => {
            if (this._unlocked && this.bgmEnabled && this.isEffectiveAudioOn()) {
              this.startBgm();
            }
          })
          .catch(() => {});
      }
      const now = this.ctx.currentTime || 0;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this._masterLevel, now);
      this.masterGain.gain.value = this._masterLevel;
      if (this._unlocked && this.ctx.state === 'running' && this.bgmEnabled && this.isEffectiveAudioOn()) {
        this.startBgm();
      }
    } catch {}
  }

  _sync() {
    if (!this.isEffectiveAudioOn()) {
      this._muteAndSuspend();
    } else if (this.ctx) {
      this._restoreGain();
    }
  }

  setYtAudioEnabled(v) {
    this.ytAudioEnabled = Boolean(v);
    this._sync();
  }

  setUserSoundEnabled(v) {
    this.userSoundEnabled = Boolean(v);
    this._sync();
  }

  setBgmEnabled(v) {
    this.bgmEnabled = Boolean(v);
    if (!this.bgmEnabled) {
      this.stopBgm();
    } else if (this.isEffectiveAudioOn() && this._unlocked && this.ctx && this.ctx.state === 'running') {
      this.startBgm();
    }
  }

  setHapticsEnabled(v) {
    this.hapticsEnabled = Boolean(v);
  }

  setPaused(v) {
    this.isPaused = Boolean(v);
    this._sync();
  }

  vibrate(pattern) {
    if (!this.hapticsEnabled || this.isPaused) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
        navigator.vibrate(pattern);
      }
    } catch {}
  }

  _ready() {
    if (!this.isEffectiveAudioOn()) return false;
    if (!this.ctx && !this.unlock()) return false;
    if (!this.ctx || !this.masterGain || this.ctx.state === 'closed') return false;
    if (this.ctx.state !== 'running') {
      try {
        Promise.resolve(this.ctx.resume())
          .then(() => {
            this._unlocked = true;
            if (this.bgmEnabled && this.isEffectiveAudioOn()) this.startBgm();
          })
          .catch(() => {});
      } catch {}
    } else {
      this._unlocked = true;
    }
    this.masterGain.gain.value = this._masterLevel;
    return true;
  }

  // ==========================================================================
  // PROCEDURAL SPY-ACTION BACKGROUND GROOVE (112 BPM, LOW-VOLUME GAIN ~ 0.11)
  // ==========================================================================
  startBgm() {
    if (
      !this.bgmEnabled ||
      !this.isEffectiveAudioOn() ||
      !this._unlocked ||
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.masterGain
    ) {
      return false;
    }
    if (this._bgmTimer !== null && this._bgmActive && this._bgmBus) {
      return true;
    }

    this.stopBgm();

    try {
      const now = this.ctx.currentTime;
      const bus = this.ctx.createGain();
      bus.gain.setValueAtTime(0.0001, now);
      bus.gain.linearRampToValueAtTime(1.0, now + 0.025);
      bus.connect(this.masterGain);

      this._bgmBus = bus;
      this._bgmActive = true;
      this._bgmNextNoteTime = now + 0.03;

      this._pumpBgmScheduler();
      this._bgmTimer = setInterval(() => this._pumpBgmScheduler(), 120);
      return true;
    } catch (err) {
      this.lastError = err?.message || String(err);
      return false;
    }
  }

  stopBgm() {
    if (this._bgmTimer !== null) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
    this._bgmActive = false;
    if (this._bgmBus) {
      try {
        const now = this.ctx ? this.ctx.currentTime : 0;
        this._bgmBus.gain.cancelScheduledValues(now);
        this._bgmBus.gain.setValueAtTime(0, now);
        this._bgmBus.disconnect();
      } catch {}
      this._bgmBus = null;
    }
    return true;
  }

  _pumpBgmScheduler() {
    if (
      !this.isEffectiveAudioOn() ||
      !this.bgmEnabled ||
      !this._unlocked ||
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this._bgmBus
    ) {
      if (!this.isEffectiveAudioOn() || !this.bgmEnabled) {
        this.stopBgm();
      }
      return;
    }

    const now = this.ctx.currentTime;
    // Prevent burst catch-up if main thread was paused or tab backgrounded
    if (this._bgmNextNoteTime < now - 0.12 || this._bgmNextNoteTime > now + 1.0) {
      this._bgmNextNoteTime = now + 0.02;
    }

    const eighthDur = 30 / 112; // 112 BPM eighth-note step (~0.2679s)
    const horizon = now + 0.24;

    while (this._bgmNextNoteTime < horizon) {
      const stepIdx = this._bgmStep % SPY_BASS_STEPS.length;
      const swingOffset = stepIdx % 2 === 1 ? 0.018 : 0;
      const tStep = this._bgmNextNoteTime + swingOffset;

      const bassNote = SPY_BASS_STEPS[stepIdx];
      if (bassNote.freq > 0) {
        this._scheduleSpyBassNote(tStep, bassNote.freq, bassNote.dur, 0.11 * bassNote.accent);
      }

      // Soft brushed spy-jazz hi-hat pattern
      if (stepIdx % 4 === 2) {
        // Crisp off-beat brushed hat accent (beats 2 & 4)
        this._scheduleSpyBrushHat(tStep, 0.052, 0.04);
      } else if (stepIdx % 4 === 0) {
        // Tight downbeat brush tick (beats 1 & 3)
        this._scheduleSpyBrushHat(tStep, 0.03, 0.024);
      } else if (stepIdx % 2 === 1) {
        // Subtle swung jazz ghost whisper
        this._scheduleSpyBrushHat(tStep, 0.024, 0.016);
      }

      // Delicate Em(maj9) spy vibraphone mystery shimmer once per 2-bar cycle
      if (stepIdx === 7) {
        this._scheduleSpyVibeDyad(tStep, 392.0, 622.25, 0.26, 0.018);
      }

      this._bgmNextNoteTime += eighthDur;
      this._bgmStep = (this._bgmStep + 1) % SPY_BASS_STEPS.length;
    }
  }

  _scheduleSpyBassNote(t0, freq, dur, peakGain) {
    if (!this.ctx || !this._bgmBus) return;
    try {
      const ctx = this.ctx;
      const t1 = t0 + Math.max(0.08, dur);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(1.35, t0);
      lp.frequency.setValueAtTime(Math.min(900, freq * 5.2), t0);
      lp.frequency.exponentialRampToValueAtTime(Math.max(90, freq * 2.05), t1);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peakGain, t0 + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t1);

      // Plucked upright bass body (triangle) + warm low-mid presence (sawtooth sub-blend)
      const oscMain = ctx.createOscillator();
      oscMain.type = 'triangle';
      oscMain.frequency.setValueAtTime(freq, t0);

      const oscSub = ctx.createOscillator();
      oscSub.type = 'sawtooth';
      oscSub.frequency.setValueAtTime(freq, t0);
      const subMix = ctx.createGain();
      subMix.gain.setValueAtTime(0.32, t0);

      oscMain.connect(lp);
      oscSub.connect(subMix);
      subMix.connect(lp);
      lp.connect(env);
      env.connect(this._bgmBus);

      oscMain.start(t0);
      oscSub.start(t0);
      oscMain.stop(t1 + 0.015);
      oscSub.stop(t1 + 0.015);
      oscMain.onended = () => {
        try {
          subMix.disconnect();
          lp.disconnect();
          env.disconnect();
        } catch {}
      };
    } catch {}
  }

  _scheduleSpyBrushHat(t0, dur, peakGain) {
    if (!this.ctx || !this._bgmBus || !this.noiseBuffer) return;
    try {
      const ctx = this.ctx;
      const t1 = t0 + Math.max(0.018, dur);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6600, t0);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peakGain, t0 + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, t1);

      src.connect(hp);
      hp.connect(env);
      env.connect(this._bgmBus);

      src.start(t0, 0.05);
      src.stop(t1 + 0.01);
      src.onended = () => {
        try {
          hp.disconnect();
          env.disconnect();
        } catch {}
      };
    } catch {}
  }

  _scheduleSpyVibeDyad(t0, fLow, fHigh, dur, peakGain) {
    if (!this.ctx || !this._bgmBus) return;
    try {
      const ctx = this.ctx;
      const t1 = t0 + dur;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peakGain, t0 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t1);
      env.connect(this._bgmBus);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(fLow, t0);
      o1.connect(env);

      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(fHigh, t0);
      o2.connect(env);

      o1.start(t0);
      o2.start(t0);
      o1.stop(t1 + 0.015);
      o2.stop(t1 + 0.015);
      o2.onended = () => {
        try {
          env.disconnect();
        } catch {}
      };
    } catch {}
  }

  // ==========================================================================
  // REAL-TIME PCM WAVEFORM TELEMETRY (AnalyserNode Float32 Verification)
  // ==========================================================================
  sampleOutputWaveform() {
    const bgmNow = Boolean(
      this._bgmActive &&
        this.bgmEnabled &&
        this.isEffectiveAudioOn() &&
        this.ctx &&
        this.ctx.state === 'running'
    );

    if (!this.analyser || !this._pcmBuf || !this.ctx) {
      return {
        rms: 0,
        peak: 0,
        maxPeakRecorded: this.maxPeakRecorded,
        ctxState: this.ctx ? this.ctx.state : 'none',
        currentTime: 0,
        masterGain: 0,
        soundsPlayed: this.soundsPlayed,
        bgmActive: false,
        lastError: this.lastError,
      };
    }

    const currentGain = this.masterGain ? this.masterGain.gain.value : 0;
    // When context is suspended or audio is disabled/muted, hardware output is strictly 0.0000
    // (avoids reading Chromium's frozen pre-suspend ring buffer on suspended AudioContext).
    if (!this.isEffectiveAudioOn() || this.ctx.state !== 'running' || currentGain <= 0.00001) {
      return {
        rms: 0,
        peak: 0,
        maxPeakRecorded: this.maxPeakRecorded,
        ctxState: this.ctx.state,
        currentTime: this.ctx.currentTime,
        masterGain: 0,
        soundsPlayed: this.soundsPlayed,
        bgmActive: false,
        lastError: this.lastError,
      };
    }

    this.analyser.getFloatTimeDomainData(this._pcmBuf);
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < this._pcmBuf.length; i++) {
      const v = Math.abs(this._pcmBuf[i]);
      sumSq += v * v;
      if (v > peak) peak = v;
    }

    const rms = Math.sqrt(sumSq / this._pcmBuf.length);
    if (peak > this.maxPeakRecorded) {
      this.maxPeakRecorded = peak;
    }
    if (peak > 0.001) {
      this.peakHistory.push(Number(peak.toFixed(4)));
      if (this.peakHistory.length > 64) this.peakHistory.shift();
    }

    return {
      rms,
      peak,
      maxPeakRecorded: this.maxPeakRecorded,
      ctxState: this.ctx.state,
      currentTime: this.ctx.currentTime,
      masterGain: currentGain,
      soundsPlayed: this.soundsPlayed,
      bgmActive: bgmNow,
      lastError: this.lastError,
    };
  }

  // ==========================================================================
  // CORE PROCEDURAL SYNTHESIS PRIMITIVES
  // ==========================================================================
  _tone({
    type = 'sine',
    f1 = 440,
    f2 = 0,
    dur = 0.16,
    gain = 0.38,
    delay = 0,
    attack = 0.004,
    filterFreq = 0,
  }) {
    if (!this._ready()) return;
    try {
      const ctx = this.ctx;
      const safeDur = Math.max(0.012, dur);
      const safeAtk = Math.min(safeDur * 0.4, Math.max(0.0015, attack));
      const t0 = ctx.currentTime + Math.max(0, delay);
      const t1 = t0 + safeDur;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(gain, t0 + safeAtk);
      env.gain.exponentialRampToValueAtTime(0.0001, t1);
      env.connect(this.masterGain);

      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, f1), t0);
      if (f2 > 20) {
        osc.frequency.exponentialRampToValueAtTime(f2, t1);
      }

      let filterNode = null;
      if (filterFreq > 0) {
        filterNode = ctx.createBiquadFilter();
        filterNode.type = 'lowpass';
        filterNode.frequency.setValueAtTime(filterFreq, t0);
        osc.connect(filterNode);
        filterNode.connect(env);
      } else {
        osc.connect(env);
      }

      osc.start(t0);
      osc.stop(t1 + 0.02);
      osc.onended = () => {
        try {
          if (filterNode) filterNode.disconnect();
          env.disconnect();
        } catch {}
      };
      this.soundsPlayed += 1;
    } catch (err) {
      this.lastError = err?.message || String(err);
    }
  }

  _noise({
    dur = 0.18,
    gain = 0.45,
    freqStart = 2400,
    freqEnd = 180,
    filterType = 'lowpass',
    q = 1.0,
    delay = 0,
    offset = 0,
  }) {
    if (!this._ready() || !this.noiseBuffer) return;
    try {
      const ctx = this.ctx;
      const safeDur = Math.max(0.015, dur);
      const t0 = ctx.currentTime + Math.max(0, delay);
      const t1 = t0 + safeDur;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(Math.max(0.1, q), t0);
      filter.frequency.setValueAtTime(Math.max(35, freqStart), t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(35, freqEnd), t1);

      const env = ctx.createGain();
      env.gain.setValueAtTime(gain, t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t1);

      src.connect(filter);
      filter.connect(env);
      env.connect(this.masterGain);

      src.start(t0, Math.max(0, Math.min(0.35, offset)));
      src.stop(t1 + 0.02);
      src.onended = () => {
        try {
          filter.disconnect();
          env.disconnect();
        } catch {}
      };
      this.soundsPlayed += 1;
    } catch (err) {
      this.lastError = err?.message || String(err);
    }
  }

  // ==========================================================================
  // COMMERCIAL PLAY-STORE ARCADE SOUND PALETTE
  // ==========================================================================

  // Crisp Tactical Laser-Sight Ratchet Click while sweeping aim angles
  playAimTick() {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this._lastAimTickMs < 48) return;
    this._lastAimTickMs = nowMs;
    this._tone({ type: 'triangle', f1: 1320, f2: 820, dur: 0.032, gain: 0.24, attack: 0.0018 });
    this._tone({ type: 'sine', f1: 2350, f2: 1550, dur: 0.018, gain: 0.12, attack: 0.0015 });
  }

  // Layered Magnum Sniper Shot: Transient Crack + Mid Body + Sub Punch + 95ms Brass Shell Clink!
  playSniperShot() {
    this.vibrate(16);
    // 1. Supersonic muzzle transient crack
    this._noise({ dur: 0.065, gain: 0.72, freqStart: 6200, freqEnd: 920, filterType: 'bandpass', q: 0.9 });
    // 2. Full-bodied gunshot blast decay
    this._noise({ dur: 0.21, gain: 0.68, freqStart: 4600, freqEnd: 220, filterType: 'lowpass' });
    // 3. Punchy midrange body snap
    this._tone({ type: 'sawtooth', f1: 460, f2: 64, dur: 0.16, gain: 0.54, attack: 0.002 });
    // 4. Deep sub-bass chest punch
    this._tone({ type: 'sine', f1: 175, f2: 42, dur: 0.2, gain: 0.62, attack: 0.002 });
    // 5. Subtle delayed (95ms) high-metallic brass shell-casing clink + floor bounce!
    this._tone({ type: 'sine', f1: 3520, f2: 2880, dur: 0.058, gain: 0.17, delay: 0.095, attack: 0.0018 });
    this._tone({ type: 'sine', f1: 5380, f2: 4620, dur: 0.034, gain: 0.09, delay: 0.095, attack: 0.0015 });
    this._tone({ type: 'sine', f1: 4180, f2: 3620, dur: 0.04, gain: 0.11, delay: 0.148, attack: 0.0018 });
  }

  // Heavy Bazooka Tube Thump + Ignition Pop + Rising Jet Thruster Whoosh!
  playRocketLaunch() {
    this.vibrate(22);
    this._tone({ type: 'sine', f1: 160, f2: 46, dur: 0.24, gain: 0.62, attack: 0.002 });
    this._tone({ type: 'triangle', f1: 310, f2: 92, dur: 0.11, gain: 0.42, attack: 0.002 });
    this._noise({ dur: 0.38, gain: 0.56, freqStart: 2100, freqEnd: 350, filterType: 'lowpass' });
    this._tone({ type: 'sawtooth', f1: 140, f2: 520, dur: 0.3, gain: 0.38, attack: 0.008, filterFreq: 1800 });
  }

  // Iconic Spy/Western Metallic Ricochet Twang ("PEW-PING!") with Pitch Glide & Bright Harmonic Ring!
  playRicochet(bounceNum = 1) {
    this.vibrate(8);
    const step = Math.min(7, Math.max(1, Number(bounceNum) || 1));
    const pitch = 920 + step * 185;

    // Metallic spark impact transient
    this._noise({ dur: 0.034, gain: 0.28, freqStart: 5200, freqEnd: 1900, filterType: 'bandpass', q: 1.8 });
    // Iconic upward whistling ricochet glide ("PEW-PING!")
    this._tone({ type: 'sine', f1: pitch * 0.82, f2: pitch * 1.76, dur: 0.16, gain: 0.46, attack: 0.002 });
    // Western Doppler brassy twang counter-glide
    this._tone({ type: 'triangle', f1: pitch * 1.18, f2: pitch * 0.58, dur: 0.13, gain: 0.28, attack: 0.002 });
    // Bright harmonic metallic ring tail
    this._tone({
      type: 'sine',
      f1: pitch * 2.04,
      f2: pitch * 1.96,
      dur: 0.22,
      gain: 0.2,
      delay: 0.01,
      attack: 0.002,
    });
  }

  // Massive Multi-Band TNT / Bazooka Explosion: Sub Shockwave (180Hz->30Hz) + Crunchy Mid Blast + Crackle Tail!
  playExplosion() {
    this.vibrate([28, 30, 42]);
    // 1. Detonation transient punch
    this._tone({ type: 'triangle', f1: 340, f2: 52, dur: 0.09, gain: 0.56, attack: 0.0018 });
    // 2. Deep sub-bass shockwave (180Hz -> 30Hz)
    this._tone({ type: 'sine', f1: 180, f2: 30, dur: 0.56, gain: 0.82, attack: 0.003 });
    this._tone({ type: 'sawtooth', f1: 118, f2: 28, dur: 0.42, gain: 0.48, attack: 0.003, filterFreq: 680 });
    // 3. Crunchy mid blast roar
    this._noise({ dur: 0.54, gain: 0.8, freqStart: 2800, freqEnd: 72, filterType: 'lowpass' });
    this._noise({ dur: 0.28, gain: 0.5, freqStart: 1450, freqEnd: 210, filterType: 'bandpass', q: 0.85 });
    // 4. Secondary crackle & debris tail
    this._noise({
      dur: 0.44,
      gain: 0.32,
      freqStart: 4800,
      freqEnd: 680,
      filterType: 'bandpass',
      q: 1.15,
      delay: 0.11,
      offset: 0.12,
    });
    this._noise({
      dur: 0.065,
      gain: 0.24,
      freqStart: 3600,
      freqEnd: 1100,
      filterType: 'highpass',
      delay: 0.17,
      offset: 0.22,
    });
    this._noise({
      dur: 0.055,
      gain: 0.2,
      freqStart: 4200,
      freqEnd: 1300,
      filterType: 'highpass',
      delay: 0.26,
      offset: 0.31,
    });
  }

  // Wooden / Ice Crate Splinter Smash Crunch
  playCrateBreak() {
    this.vibrate(10);
    this._noise({ dur: 0.16, gain: 0.5, freqStart: 2200, freqEnd: 260, filterType: 'lowpass' });
    this._noise({ dur: 0.055, gain: 0.34, freqStart: 3600, freqEnd: 1200, filterType: 'bandpass', q: 1.4 });
    this._tone({ type: 'triangle', f1: 260, f2: 92, dur: 0.13, gain: 0.42, attack: 0.002 });
    this._tone({ type: 'sine', f1: 155, f2: 68, dur: 0.11, gain: 0.32, attack: 0.002 });
  }

  // Expressive Cartoon Ragdoll Bandit Knockout Pop + Ascending Whistle + Shimmer!
  playBanditKO(combo = 1) {
    this.vibrate(14);
    const step = Math.min(5, Math.max(1, Number(combo) || 1));
    const base = 520 + step * 95;
    this._tone({ type: 'triangle', f1: 245, f2: 76, dur: 0.13, gain: 0.4, attack: 0.002 });
    this._tone({ type: 'sine', f1: base, f2: base * 1.72, dur: 0.19, gain: 0.48, attack: 0.003 });
    this._tone({ type: 'sine', f1: base * 2, dur: 0.14, gain: 0.18, delay: 0.045, attack: 0.002 });
  }

  // Sharp Steel Chain Link Snap
  playChainSnap() {
    this._tone({ type: 'sine', f1: 1820, f2: 760, dur: 0.11, gain: 0.44, attack: 0.0018 });
    this._tone({ type: 'triangle', f1: 3240, f2: 2180, dur: 0.08, gain: 0.24, attack: 0.0018 });
    this._noise({ dur: 0.04, gain: 0.22, freqStart: 5000, freqEnd: 2400, filterType: 'highpass' });
  }

  // Heavy Iron Boulder Impact Thud
  playBoulderThud() {
    this.vibrate(18);
    this._noise({ dur: 0.19, gain: 0.46, freqStart: 680, freqEnd: 78, filterType: 'lowpass' });
    this._tone({ type: 'sine', f1: 140, f2: 34, dur: 0.26, gain: 0.62, attack: 0.002 });
    this._tone({ type: 'triangle', f1: 195, f2: 58, dur: 0.12, gain: 0.32, attack: 0.002 });
  }

  // Laser Gate / Mechanical Switch Toggle Beep
  playSwitchToggle() {
    this._tone({ type: 'triangle', f1: 1400, f2: 900, dur: 0.035, gain: 0.26, attack: 0.0018 });
    this._tone({ type: 'sine', f1: 660, f2: 1046.5, dur: 0.15, gain: 0.44, attack: 0.0025 });
    this._tone({ type: 'sine', f1: 1318.51, dur: 0.11, gain: 0.2, delay: 0.035, attack: 0.002 });
  }

  // Sequential Victory Star-Pop Glockenspiel/Bell Chime (1->E5 659.25Hz, 2->G5 783.99Hz, 3->C6 1046.5Hz)
  playStarDing(starIndex = 1) {
    const idx = Math.max(1, Math.min(3, Math.round(Number(starIndex) || 1)));
    const pitches = [659.25, 783.99, 1046.5];
    const freq = pitches[idx - 1];

    this.vibrate(idx === 3 ? [12, 18, 22] : 10);

    // 1. Fundamental resonant crystal bell tone
    this._tone({
      type: 'sine',
      f1: freq,
      dur: idx === 3 ? 0.52 : 0.4,
      gain: 0.48,
      attack: 0.0022,
    });
    // 2. Warm glockenspiel mallet body
    this._tone({
      type: 'triangle',
      f1: freq,
      dur: 0.19,
      gain: 0.24,
      attack: 0.002,
    });
    // 3. Bright shimmer octave harmonic overtone
    this._tone({
      type: 'sine',
      f1: freq * 2,
      dur: idx === 3 ? 0.36 : 0.26,
      gain: 0.22,
      delay: 0.004,
      attack: 0.002,
    });
    // 4. Metallic glockenspiel strike sparkle partial
    this._tone({
      type: 'sine',
      f1: freq * 2.996,
      dur: 0.11,
      gain: 0.12,
      attack: 0.0018,
    });
    // 5. Extra triumphant 3rd-star major fifth halo (G6)
    if (idx === 3) {
      this._tone({
        type: 'sine',
        f1: 1567.98,
        dur: 0.32,
        gain: 0.16,
        delay: 0.028,
        attack: 0.002,
      });
    }
  }

  // Crisp Metallic Gold Coin Reward Clink (B5 -> E6 Dual-Sine Metallic Ring)
  playCoinClink() {
    this.vibrate(8);
    // Initial B5 (987.77 Hz) coin edge strike + metallic transient overtone
    this._tone({ type: 'sine', f1: 987.77, dur: 0.1, gain: 0.38, attack: 0.0018 });
    this._tone({ type: 'sine', f1: 2380.5, dur: 0.06, gain: 0.14, attack: 0.0015 });
    // Gleaming E6 (1318.51 Hz) dual-sine metallic ring tail
    this._tone({ type: 'sine', f1: 1318.51, dur: 0.34, gain: 0.44, delay: 0.055, attack: 0.002 });
    this._tone({ type: 'sine', f1: 2637.02, dur: 0.24, gain: 0.19, delay: 0.058, attack: 0.002 });
  }

  // Triumphant Stage-Clear Spy Fanfare Arpeggio (C5 -> E5 -> G5 -> C6)
  playVictory(stars = 3) {
    this.vibrate([18, 25, 18, 35]);
    const count = Math.max(1, Math.min(3, Number(stars) || 3));
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < Math.min(notes.length, count + 1); i++) {
      const d = i * 0.082;
      this._tone({ type: 'triangle', f1: notes[i], dur: 0.34, gain: 0.46, delay: d, attack: 0.004 });
      this._tone({ type: 'sine', f1: notes[i] * 0.5, dur: 0.3, gain: 0.25, delay: d, attack: 0.005 });
      this._tone({ type: 'sine', f1: notes[i] * 2, dur: 0.2, gain: 0.12, delay: d + 0.004, attack: 0.003 });
    }
  }

  // Expressive Descending Spy-Brass Fail Wah-Waaah
  playFail() {
    this._tone({ type: 'sawtooth', f1: 315, f2: 252, dur: 0.18, gain: 0.34, attack: 0.006, filterFreq: 1150 });
    this._tone({ type: 'triangle', f1: 157.5, f2: 126, dur: 0.18, gain: 0.24, attack: 0.006 });
    this._tone({
      type: 'sawtooth',
      f1: 242,
      f2: 132,
      dur: 0.34,
      gain: 0.36,
      delay: 0.17,
      attack: 0.008,
      filterFreq: 920,
    });
    this._tone({ type: 'triangle', f1: 121, f2: 66, dur: 0.34, gain: 0.26, delay: 0.17, attack: 0.008 });
  }

  // Crisp Tactile UI Button Pop
  playUiTap() {
    this._tone({ type: 'sine', f1: 800, f2: 1120, dur: 0.068, gain: 0.34, attack: 0.002 });
    this._tone({ type: 'triangle', f1: 1600, f2: 2040, dur: 0.032, gain: 0.12, attack: 0.0018 });
  }
}

export const soundFX = new BallisticSoundEngine();
