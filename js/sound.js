// StillRoom Sound Engine - Web Audio API Synthesis and Ambient Loops

const PROFILES = {
  portable: {
    click: [2300, 3400],
    thump: 210,
    bellPitch: 2794,
    weight: 1,
  },
  bureau: {
    click: [1500, 2300],
    thump: 140,
    bellPitch: 2349,
    weight: 1.35,
  },
};

const AMBIENCE_URLS = {
  fire: "./assets/audio/Ambiance%20Fire%20-%20Claude.mp3",
  nature: "./assets/audio/Ambiance%20Nature%20-%20Claude.mp3",
  rain: "./assets/audio/Ambiance%20pluie.mp3",
};

export class TypewriterSoundEngine {
  constructor() {
    this.ctx = null;
    this.out = null;
    this.fx = null;
    this.bed = null;
    this.noise = null;
    this.brown = null;
    this.profile = PROFILES.portable;
    this.volume = 0.7;
    this.keyVolume = 0.75;
    this.ambienceVolume = 0.45;
    this.muted = false;
    this.recordings = new Map();
    this.loops = [];
    this.ambienceTurn = 0;
    this.crackle = null;
  }

  get ready() {
    return !!this.ctx && this.ctx.state === "running" && !this.muted;
  }

  async wake() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      const ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor();
      this.out = ctx.createGain();
      this.fx = ctx.createGain();
      this.bed = ctx.createGain();

      this.fx.connect(this.out);
      this.bed.connect(this.out);
      this.out.connect(compressor);
      compressor.connect(ctx.destination);

      const length = 2 * ctx.sampleRate;
      this.noise = ctx.createBuffer(1, length, ctx.sampleRate);
      this.brown = ctx.createBuffer(1, length, ctx.sampleRate);

      const noiseData = this.noise.getChannelData(0);
      const brownData = this.brown.getChannelData(0);
      let lastBrown = 0;

      for (let i = 0; i < length; i++) {
        const white = 2 * Math.random() - 1;
        noiseData[i] = white;
        lastBrown = (lastBrown + 0.02 * white) / 1.02;
        brownData[i] = 3.5 * lastBrown;
      }

      this.ctx = ctx;
      this.applyVolume();
    }

    try {
      if (this.ctx.state !== "running") {
        await this.ctx.resume();
      }
    } catch (e) {
      return false;
    }

    return this.ctx.state === "running";
  }

  configure({ machine = "portable", volume = 70, keyVolume = 75, ambienceVolume = 45, muted = false } = {}) {
    if (PROFILES[machine]) {
      this.profile = PROFILES[machine];
    }
    this.volume = volume / 100;
    this.keyVolume = (keyVolume != null ? keyVolume : volume) / 100;
    this.ambienceVolume = (ambienceVolume != null ? ambienceVolume : 45) / 100;
    this.muted = muted;
    this.applyVolume();
  }

  applyVolume() {
    if (this.out) {
      this.out.gain.value = this.muted ? 0 : 1;
    }
    if (this.fx) {
      this.fx.gain.value = this.muted ? 0 : Math.pow(this.keyVolume, 1.6);
    }
    if (this.bed) {
      this.bed.gain.value = this.muted ? 0 : Math.pow(this.ambienceVolume, 1.6);
    }
  }

  setKeyVolume(val) {
    this.keyVolume = val / 100;
    if (this.fx) {
      this.fx.gain.value = this.muted ? 0 : Math.pow(this.keyVolume, 1.6);
    }
  }

  setAmbienceVolume(val) {
    this.ambienceVolume = val / 100;
    if (this.bed) {
      this.bed.gain.value = this.muted ? 0 : Math.pow(this.ambienceVolume, 1.6);
    }
  }

  rand(min, max) {
    return min + Math.random() * (max - min);
  }

  burst(options) {
    const ctx = this.ctx;
    const time = ctx.currentTime + (options.delay != null ? options.delay : 0);
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.playbackRate.value = options.rate != null ? options.rate : 1;

    const filter = ctx.createBiquadFilter();
    filter.type = options.type != null ? options.type : "bandpass";
    filter.Q.value = options.q != null ? options.q : 1;
    filter.frequency.setValueAtTime(options.f, time);

    if (options.f2) {
      filter.frequency.exponentialRampToValueAtTime(options.f2, time + options.duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(options.gain, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + options.duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(options.to != null ? options.to : this.fx);

    source.start(time, 1.5 * Math.random());
    source.stop(time + options.duration + 0.03);
  }

  tone(options) {
    const ctx = this.ctx;
    const time = ctx.currentTime + (options.delay != null ? options.delay : 0);
    const osc = ctx.createOscillator();
    osc.type = options.wave != null ? options.wave : "sine";
    osc.frequency.setValueAtTime(options.f, time);

    if (options.f2) {
      osc.frequency.exponentialRampToValueAtTime(options.f2, time + options.duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(options.gain, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + options.duration);

    osc.connect(gain);
    gain.connect(this.fx);

    osc.start(time);
    osc.stop(time + options.duration + 0.03);
  }

  key() {
    if (!this.ready) return;
    const p = this.profile;
    const rate = this.rand(0.93, 1.08);

    // Key strike click burst
    this.burst({
      f: this.rand(p.click[0], p.click[1]),
      q: 0.9,
      duration: 0.036 * p.weight,
      gain: 0.5,
      rate,
    });

    // High frequency mechanical click
    this.burst({
      type: "highpass",
      f: 6000,
      duration: 0.012,
      gain: 0.16,
    });

    // Low mechanical body thump
    this.tone({
      wave: "triangle",
      f: p.thump * rate,
      f2: 0.45 * p.thump,
      duration: 0.06 * p.weight,
      gain: 0.26 * p.weight,
    });

    // Metallic rebound ring
    this.burst({
      f: 1700,
      q: 1.4,
      duration: 0.02,
      gain: 0.07,
      delay: 0.045,
    });
  }

  click() {
    this.key();
  }

  typeSentence(text, targetElement, speedMs = 45, onDone = null) {
    let index = 0;
    targetElement.textContent = "";
    this.wake().catch(() => {});

    const timer = setInterval(() => {
      if (index >= text.length) {
        clearInterval(timer);
        if (onDone) onDone();
        return;
      }
      const char = text[index];
      targetElement.textContent += char;

      if (char === " ") {
        this.space();
      } else if (char === "\n") {
        this.carriageReturn();
      } else {
        this.key();
      }
      index++;
    }, speedMs);

    return () => clearInterval(timer);
  }

  space() {
    if (!this.ready) return;
    const p = this.profile;
    this.burst({
      type: "lowpass",
      f: this.rand(600, 800) / p.weight,
      duration: 0.075 * p.weight,
      gain: 0.5,
    });
    this.tone({
      f: 118 / p.weight,
      f2: 68 / p.weight,
      duration: 0.085,
      gain: 0.3,
    });
  }

  erase() {
    if (!this.ready) return;
    this.burst({
      f: 1400,
      q: 2,
      duration: 0.03,
      gain: 0.2,
    });
  }

  blocked() {
    if (!this.ready) return;
    this.tone({
      wave: "triangle",
      f: 90,
      f2: 60,
      duration: 0.09,
      gain: 0.25,
    });
  }

  bell() {
    if (!this.ready) return;
    const f = this.profile.bellPitch;
    this.tone({ f, duration: 1.4, gain: 0.15 });
    this.tone({ f: 2.006 * f, duration: 0.6, gain: 0.045 });
    this.tone({ f: 2.98 * f, duration: 0.25, gain: 0.02 });
    this.burst({ type: "highpass", f: 5000, duration: 0.01, gain: 0.1 });
  }

  carriageReturn() {
    if (!this.ready) return;
    const w = this.profile.weight;
    // Lever pull glide
    this.burst({
      f: 900,
      f2: 2600,
      q: 1.5,
      duration: 0.2 * w,
      gain: 0.13,
    });

    // Ratchet clicks (11 clicks)
    for (let t = 0; t < 11; t++) {
      this.burst({
        f: 3000 / w,
        q: 4,
        duration: 0.01,
        gain: 0.15,
        delay: 0.016 * t * w,
      });
    }

    // Carriage stop clack
    this.tone({
      wave: "triangle",
      f: 150 / w,
      f2: 60 / w,
      duration: 0.1,
      gain: 0.42,
      delay: 0.21 * w,
    });
    this.burst({
      type: "lowpass",
      f: 500,
      duration: 0.08,
      gain: 0.4,
      delay: 0.21 * w,
    });
  }

  loop(buffer, filters, targetGain) {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    let node = source;
    for (const [type, freq] of filters) {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = 0.5;
      node.connect(filter);
      node = filter;
    }

    const gainNode = ctx.createGain();
    gainNode.gain.value = 0.0001;
    gainNode.gain.exponentialRampToValueAtTime(targetGain, ctx.currentTime + 1.2);

    node.connect(gainNode);
    gainNode.connect(this.bed);

    source.start();
    this.loops.push({ source, gain: gainNode });
  }

  setAmbience(ambience) {
    if (!this.ctx) return;
    if (this.crackle) {
      clearInterval(this.crackle);
      this.crackle = null;
    }

    for (const { source, gain } of this.loops) {
      try {
        gain.gain.cancelScheduledValues(this.ctx.currentTime);
        gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
        source.stop(this.ctx.currentTime + 1);
      } catch (e) {}
    }
    this.loops = [];

    const turn = ++this.ambienceTurn;
    if (ambience === "silence" || !ambience) return;

    if (ambience === "fire_rain") {
      Promise.all([this.recording("fire"), this.recording("rain")]).then(([fireBuf, rainBuf]) => {
        if (turn !== this.ambienceTurn || !this.ctx) return;
        if (fireBuf) {
          this.loopRecording(fireBuf, 0.42);
        } else {
          this.synthAmbience("fire");
        }
        if (rainBuf) {
          this.loopRecording(rainBuf, 0.36);
        } else {
          this.synthAmbience("rain");
        }
      });
      return;
    }

    this.recording(ambience).then((buffer) => {
      if (turn === this.ambienceTurn && this.ctx) {
        if (buffer) {
          this.loopRecording(buffer);
        } else {
          this.synthAmbience(ambience);
        }
      }
    });
  }

  recording(ambience) {
    let promise = this.recordings.get(ambience);
    if (!promise) {
      const url = AMBIENCE_URLS[ambience];
      if (!url) return Promise.resolve(null);

      promise = fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
        .then((data) => this.ctx.decodeAudioData(data))
        .catch((err) => {
          console.warn("Failed to load recording, falling back to synth:", err);
          return null;
        });

      this.recordings.set(ambience, promise);
    }
    return promise;
  }

  loopRecording(buffer, targetGain = 0.5) {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0.05;
    source.loopEnd = Math.max(0.1, buffer.duration - 0.05);

    const gainNode = ctx.createGain();
    gainNode.gain.value = 0.0001;
    gainNode.gain.exponentialRampToValueAtTime(targetGain, ctx.currentTime + 1.5);

    source.connect(gainNode);
    gainNode.connect(this.bed);

    source.start(0, 0.05);
    this.loops.push({ source, gain: gainNode });
  }

  synthAmbience(ambience) {
    if (ambience === "rain") {
      this.loop(this.noise, [["highpass", 1400], ["lowpass", 7500]], 0.03);
      this.loop(this.brown, [["lowpass", 420]], 0.22);
    } else if (ambience === "fire") {
      this.loop(this.brown, [["lowpass", 520]], 0.3);
      this.crackle = setInterval(() => {
        if (!this.ready) return;
        this.burst({
          to: this.bed,
          f: this.rand(2000, 4800),
          q: 2,
          duration: 0.015,
          gain: this.rand(0.04, 0.16),
        });
      }, 350);
    } else if (ambience === "nature") {
      this.loop(this.brown, [["lowpass", 300]], 0.15);
      this.loop(this.noise, [["highpass", 2000], ["lowpass", 4000]], 0.02);
    } else if (ambience === "night_wind") {
      this.loop(this.brown, [["lowpass", 260]], 0.22);
      this.loop(this.noise, [["bandpass", 520]], 0.018);
    } else if (ambience === "drizzle") {
      this.loop(this.noise, [["highpass", 2200], ["lowpass", 6500]], 0.022);
      this.loop(this.brown, [["lowpass", 320]], 0.12);
      this.crackle = setInterval(() => {
        if (!this.ready) return;
        this.burst({
          to: this.bed,
          f: this.rand(1200, 2800),
          q: 6,
          duration: 0.025,
          gain: this.rand(0.015, 0.05),
        });
      }, 420);
    } else if (ambience === "river") {
      this.loop(this.brown, [["lowpass", 650]], 0.28);
      this.loop(this.noise, [["bandpass", 950], ["lowpass", 2800]], 0.04);
    } else if (ambience === "fan") {
      this.loop(this.brown, [["lowpass", 190]], 0.34);
      this.loop(this.noise, [["lowpass", 480]], 0.014);
    } else if (ambience === "white_noise") {
      this.loop(this.noise, [["lowpass", 5200]], 0.036);
    } else if (ambience === "brown_noise") {
      this.loop(this.brown, [["lowpass", 340]], 0.32);
    }
  }
}
