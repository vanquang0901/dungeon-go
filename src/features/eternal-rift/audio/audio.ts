/**
 * Âm thanh tổng hợp hoàn toàn bằng WebAudio (không dùng file): hiệu ứng cho
 * mọi SfxName và nhạc nền procedural đổi theo bối cảnh (hub / chiến đấu /
 * boss / boss cuối / thư thái). Chỉ khởi động sau thao tác đầu tiên của người
 * chơi để tuân thủ chính sách autoplay của trình duyệt.
 */

import type { SfxName } from "../game/sfx";

export type MusicMood = "hub" | "battle" | "boss" | "final" | "calm";

type N = number | null;

interface MoodDef {
  bpm: number;
  /** Nốt gốc (MIDI). */
  root: number;
  scale: number[];
  /** Bậc của hợp âm theo từng ô nhịp. */
  prog: number[];
  /** Giai điệu: 16 bước mỗi ô nhịp, giá trị là bậc trong thang âm. */
  lead: N[][];
  leadWave: OscillatorType;
  leadVol: number;
  /** Hợp âm rải: bậc tương đối so với gốc hợp âm, theo bước 1/16. */
  arp: N[];
  arpVol: number;
  bass: N[];
  bassVol: number;
  kick: number[];
  snare: number[];
  hat: number[];
  pad: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const HARM = [0, 2, 3, 5, 7, 8, 11];
const _ = null;

const MOODS: Record<MusicMood, MoodDef> = {
  hub: {
    bpm: 88, root: 60, scale: MAJOR, prog: [0, 5, 3, 4],
    lead: [
      [4, _, _, _, 7, _, _, _, 6, _, 4, _, _, _, _, _],
      [5, _, _, _, 7, _, _, _, 9, _, 7, _, _, _, _, _],
      [8, _, _, _, 7, _, 5, _, _, _, 7, _, _, _, _, _],
      [6, _, _, _, 4, _, _, _, 6, _, 8, _, 7, _, _, _],
    ],
    leadWave: "sine", leadVol: 0.2,
    arp: [0, _, 2, _, 4, _, 2, _, 7, _, 4, _, 2, _, 4, _], arpVol: 0.1,
    bass: [0, _, _, _, _, _, _, _, 0, _, _, _, _, _, 4, _], bassVol: 0.16,
    kick: [], snare: [], hat: [], pad: 0.05,
  },
  calm: {
    bpm: 74, root: 65, scale: MAJOR, prog: [0, 3, 0, 4],
    lead: [
      [7, _, _, _, _, _, 9, _, _, _, _, _, 8, _, _, _],
      [10, _, _, _, _, _, 8, _, _, _, _, _, 7, _, _, _],
      [9, _, _, _, _, _, 7, _, _, _, 4, _, _, _, _, _],
      [6, _, _, _, 8, _, _, _, 11, _, _, _, _, _, _, _],
    ],
    leadWave: "sine", leadVol: 0.2,
    arp: [0, _, _, _, 4, _, _, _, 2, _, _, _, 4, _, _, _], arpVol: 0.1,
    bass: [0, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _], bassVol: 0.14,
    kick: [], snare: [], hat: [], pad: 0.07,
  },
  battle: {
    bpm: 136, root: 57, scale: MINOR, prog: [0, 5, 2, 6],
    lead: [
      [7, _, 7, 9, _, 7, _, 4, 7, _, 9, _, 11, _, 9, _],
      [9, _, 9, 11, _, 9, _, 7, 5, _, 7, _, 9, _, 7, _],
      [8, _, 8, 9, _, 11, _, 9, 8, _, 6, _, 4, _, 6, _],
      [6, _, 8, _, 10, _, 8, _, 6, _, 8, 10, 11, _, 10, _],
    ],
    leadWave: "square", leadVol: 0.075,
    arp: [0, _, 4, _, 7, _, 4, _, 0, _, 4, _, 7, _, 4, _], arpVol: 0.05,
    bass: [0, _, 0, _, 0, _, 0, 7, 0, _, 0, _, 0, _, 4, 7], bassVol: 0.2,
    kick: [0, 6, 8, 14], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], pad: 0.035,
  },
  boss: {
    bpm: 150, root: 50, scale: HARM, prog: [0, 0, 5, 4],
    lead: [
      [14, _, _, 14, _, _, 13, _, 14, _, _, _, 11, _, 9, _],
      [14, _, _, 14, _, _, 13, _, 14, _, 16, _, 18, _, 16, _],
      [12, _, _, 12, _, _, 11, _, 12, _, _, _, 9, _, 7, _],
      [11, _, 13, _, 11, _, 9, _, 8, _, 9, _, 11, 13, 15, _],
    ],
    leadWave: "sawtooth", leadVol: 0.06,
    arp: [7, 9, 11, 9, 7, 9, 11, 9, 7, 9, 11, 9, 7, 9, 11, 14], arpVol: 0.035,
    bass: [0, 0, _, 0, 0, _, 0, _, 0, 0, _, 0, 0, _, 7, 4], bassVol: 0.22,
    kick: [0, 3, 6, 8, 11, 14], snare: [4, 12], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], pad: 0.04,
  },
  final: {
    bpm: 164, root: 52, scale: MINOR, prog: [0, 5, 3, 4],
    lead: [
      [14, _, 11, _, 9, _, 11, _, 14, _, _, 16, _, 14, _, _],
      [12, _, 9, _, 7, _, 9, _, 12, _, _, 14, _, 12, _, _],
      [10, _, 12, _, 14, _, 12, _, 10, _, 12, _, 14, _, 17, _],
      [18, _, _, 17, _, _, 15, _, 13, _, 15, _, 17, 18, 20, _],
    ],
    leadWave: "sawtooth", leadVol: 0.065,
    arp: [7, 11, 14, 11, 7, 11, 14, 11, 9, 11, 14, 11, 9, 11, 14, 16], arpVol: 0.04,
    bass: [0, 0, 7, 0, 0, 7, 0, 0, 0, 0, 7, 0, 0, 7, 4, 7], bassVol: 0.22,
    kick: [0, 2, 6, 8, 10, 14], snare: [4, 12, 15], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], pad: 0.05,
  },
};

const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioSys {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last: Partial<Record<SfxName, number>> = {};
  private mood: MusicMood | null = null;
  private nextMood: MusicMood | null = null;
  private step = 0;
  private nextT = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  musicVol = 0.6;
  sfxVol = 0.8;
  muted = false;

  get started() {
    return !!this.ctx;
  }

  /** Gọi trong một sự kiện do người dùng tạo ra (click / phím). */
  start() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 5;
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.connect(comp);
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.master);
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.applyVolumes();
      this.timer = setInterval(() => this.schedule(), 60);
      if (this.nextMood) this.setMood(this.nextMood);
    } catch {
      this.ctx = null;
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  setVolumes(music: number, sfx: number) {
    this.musicVol = music;
    this.sfxVol = sfx;
    this.applyVolumes();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx || !this.master || !this.sfxBus || !this.musicBus) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(this.sfxVol, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.musicVol * 0.85, t, 0.2);
  }

  /* -------------------------------- voices ------------------------------- */

  private tone(
    bus: GainNode, t: number, f0: number, f1: number, dur: number, vol: number,
    type: OscillatorType = "sine", attack = 0.004,
  ) {
    const ctx = this.ctx as AudioContext;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(bus);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private noise(
    bus: GainNode, t: number, dur: number, vol: number, f0: number, f1: number,
    type: BiquadFilterType = "bandpass", q = 1,
  ) {
    const ctx = this.ctx as AudioContext;
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(Math.max(30, f0), t);
    if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.03);
  }

  /* ---------------------------------- sfx -------------------------------- */

  /** Một nốt nhạc ngắn (nửa cung so với La4) cho phản hồi combo / nhịp trong mini game. */
  blip(semitone: number, dur = 0.16, vol = 0.12) {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || this.muted) return;
    const f = 440 * Math.pow(2, semitone / 12);
    this.tone(bus, ctx.currentTime, f, f, dur, vol, "triangle", 0.005);
    this.tone(bus, ctx.currentTime, f * 2, f * 2, dur * 0.6, vol * 0.22, "sine", 0.005);
  }

  play(name: SfxName, vol = 1) {
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || this.muted) return;
    const now = ctx.currentTime;
    const gap = name === "hit" || name === "coin" || name === "step" || name === "kill" ? 0.045 : 0.03;
    if ((this.last[name] ?? -1) > now - gap) return;
    this.last[name] = now;
    const v = vol;
    const r = 0.94 + Math.random() * 0.12;
    const T = (f0: number, f1: number, dur: number, vv: number, type: OscillatorType = "sine", dt = 0, atk = 0.004) =>
      this.tone(bus, now + dt, f0 * r, f1 * r, dur, vv * v, type, atk);
    const Nz = (dur: number, vv: number, f0: number, f1: number, type: BiquadFilterType = "bandpass", q = 1, dt = 0) =>
      this.noise(bus, now + dt, dur, vv * v, f0, f1, type, q);
    switch (name) {
      case "step": Nz(0.05, 0.05, 900, 400, "lowpass"); break;
      case "swing": Nz(0.13, 0.2, 900, 3400, "bandpass", 1.4); break;
      case "swingHeavy": Nz(0.24, 0.3, 380, 2200, "bandpass", 1.2); T(150, 70, 0.2, 0.14, "triangle"); break;
      case "hit": Nz(0.07, 0.3, 2400, 700, "bandpass", 0.9); T(250, 110, 0.08, 0.22, "square"); break;
      case "hitHeavy": Nz(0.16, 0.42, 1500, 240, "lowpass"); T(140, 46, 0.22, 0.42, "sine"); break;
      case "crit": Nz(0.09, 0.3, 3200, 900); T(900, 1700, 0.09, 0.2, "triangle"); T(1700, 2400, 0.14, 0.14, "sine", 0.05); break;
      case "shoot": Nz(0.09, 0.2, 1800, 5200, "bandpass", 2); T(700, 320, 0.09, 0.14, "triangle"); break;
      case "cast": T(520, 1250, 0.2, 0.17, "sine"); T(780, 1870, 0.2, 0.09, "triangle", 0.03); break;
      case "dash": Nz(0.2, 0.26, 500, 4200, "bandpass", 0.8); break;
      case "hurt": T(320, 120, 0.22, 0.34, "sawtooth"); Nz(0.14, 0.26, 900, 260, "lowpass"); break;
      case "coin": T(1320, 1320, 0.06, 0.13, "square"); T(1980, 1980, 0.14, 0.13, "square", 0.055); break;
      case "heal": T(520, 780, 0.16, 0.17, "sine"); T(780, 1040, 0.2, 0.15, "sine", 0.09); T(1040, 1560, 0.26, 0.1, "sine", 0.18); break;
      case "pickup": T(880, 1320, 0.1, 0.14, "triangle"); break;
      case "loot": [0, 4, 7, 12, 16].forEach((s, i) => T(midiHz(72 + s), midiHz(72 + s), 0.22, 0.15, "triangle", i * 0.065)); break;
      case "explode": Nz(0.5, 0.52, 1700, 70, "lowpass"); T(120, 34, 0.42, 0.5, "sine"); break;
      case "freeze": T(2100, 3300, 0.12, 0.12, "triangle"); T(2800, 1500, 0.26, 0.1, "sine", 0.05); Nz(0.24, 0.14, 5200, 8200, "highpass"); break;
      case "zap": T(1500, 180, 0.13, 0.17, "sawtooth"); Nz(0.1, 0.2, 4200, 1500, "bandpass", 3); break;
      case "kill": T(520, 1040, 0.09, 0.13, "triangle"); Nz(0.1, 0.14, 1400, 3200); break;
      case "waveStart": T(392, 392, 0.2, 0.17, "triangle"); T(523, 523, 0.2, 0.17, "triangle", 0.14); T(784, 784, 0.4, 0.19, "triangle", 0.28); break;
      case "waveClear": [0, 4, 7, 12].forEach((s, i) => T(midiHz(67 + s), midiHz(67 + s), 0.3, 0.17, "triangle", i * 0.1)); T(midiHz(84), midiHz(84), 0.6, 0.13, "sine", 0.42); break;
      case "bossRoar": T(110, 52, 0.95, 0.5, "sawtooth", 0, 0.05); T(82, 40, 1.05, 0.36, "square", 0.03, 0.05); Nz(0.9, 0.3, 500, 110, "lowpass"); break;
      case "bossDie": Nz(1.3, 0.5, 2400, 60, "lowpass"); T(220, 30, 1.2, 0.45, "sawtooth"); [0, 3, 7, 12].forEach((s, i) => T(midiHz(60 + s), midiHz(60 + s), 0.5, 0.14, "triangle", 0.35 + i * 0.13)); break;
      case "telegraph": T(660, 660, 0.07, 0.11, "square"); T(660, 660, 0.07, 0.11, "square", 0.11); break;
      case "ult": T(180, 1500, 0.55, 0.3, "sawtooth", 0, 0.03); Nz(0.6, 0.3, 300, 6200, "bandpass", 0.7); T(1560, 2340, 0.5, 0.16, "sine", 0.4); break;
      case "shield": T(440, 660, 0.14, 0.17, "sine"); T(880, 1320, 0.26, 0.12, "triangle", 0.07); break;
      case "potion": [0, 1, 2].forEach((i) => T(300 + i * 70, 520 + i * 90, 0.08, 0.15, "sine", i * 0.085)); break;
      case "death": [0, -2, -5, -9, -12].forEach((s, i) => T(midiHz(64 + s), midiHz(64 + s), 0.34, 0.2, "triangle", i * 0.17)); break;
      case "victory": [0, 4, 7, 12, 7, 12, 16, 19].forEach((s, i) => T(midiHz(72 + s), midiHz(72 + s), 0.3, 0.17, "triangle", i * 0.115)); break;
      case "ui": T(760, 940, 0.06, 0.1, "triangle"); break;
      case "splash": Nz(0.3, 0.2, 1100, 320, "lowpass", 0.7); T(320, 130, 0.12, 0.09); break;
      case "chop": Nz(0.07, 0.3, 1500, 600, "bandpass", 1.2); T(190, 90, 0.09, 0.2, "triangle"); break;
      case "clink": T(1900, 1720, 0.1, 0.15, "triangle"); T(2850, 2640, 0.13, 0.07, "sine", 0.01); Nz(0.03, 0.1, 4200, 3200, "highpass"); break;
      case "pop": T(520, 900, 0.07, 0.2); break;
      case "fanfare": T(523, 523, 0.12, 0.15, "triangle"); T(659, 659, 0.12, 0.15, "triangle", 0.11); T(784, 784, 0.12, 0.15, "triangle", 0.22); T(1047, 1047, 0.34, 0.17, "triangle", 0.33); break;
      case "fail": T(330, 220, 0.18, 0.13, "triangle"); T(220, 147, 0.28, 0.12, "triangle", 0.16); break;
      case "tick": T(1250, 1250, 0.03, 0.09, "square"); break;
      case "reel": T(680, 760, 0.035, 0.07, "square"); break;
      case "whoosh": Nz(0.16, 0.16, 500, 2400, "bandpass", 0.9); break;
      case "upgrade": [0, 7, 12, 16, 19].forEach((s, i) => T(midiHz(69 + s), midiHz(69 + s), 0.3, 0.15, "triangle", i * 0.055)); Nz(0.4, 0.1, 5200, 9000, "highpass"); break;
      case "thud": T(110, 40, 0.24, 0.42, "sine"); Nz(0.14, 0.26, 700, 130, "lowpass"); break;
      case "spawn": T(240, 720, 0.24, 0.1, "sine"); Nz(0.2, 0.08, 1200, 4200); break;
      case "poison": [0, 1, 2].forEach((i) => T(420 - i * 60, 240 - i * 30, 0.09, 0.12, "sine", i * 0.06)); break;
      case "block": T(1250, 820, 0.09, 0.2, "square"); Nz(0.07, 0.22, 3200, 1500, "bandpass", 2); break;
    }
  }

  /* --------------------------------- nhạc -------------------------------- */

  setMood(mood: MusicMood) {
    this.nextMood = mood;
    if (!this.ctx || !this.musicBus) return;
    if (this.mood === mood) return;
    this.mood = mood;
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.12;
  }

  private note(m: MoodDef, degree: number, chord = 0) {
    const d = degree + chord;
    const oct = Math.floor(d / 7);
    return m.root + m.scale[((d % 7) + 7) % 7] + oct * 12;
  }

  private schedule() {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus || !this.mood) return;
    if (ctx.state !== "running") return;
    const m = MOODS[this.mood];
    const stepDur = 60 / m.bpm / 4;
    if (this.nextT < ctx.currentTime - 0.3) this.nextT = ctx.currentTime + 0.05;
    while (this.nextT < ctx.currentTime + 0.22) {
      const t = this.nextT;
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16) % m.prog.length;
      const chord = m.prog[bar];
      // pad: mỗi ô nhịp một hợp âm ngân
      if (s === 0 && m.pad > 0) {
        for (const dg of [0, 2, 4]) {
          const hz = midiHz(this.note(m, dg, chord));
          this.tone(bus, t, hz, hz, stepDur * 16.5, m.pad, "triangle", stepDur * 3);
          this.tone(bus, t, hz * 1.004, hz * 1.004, stepDur * 16.5, m.pad * 0.6, "sine", stepDur * 3);
        }
      }
      const b = m.bass[s];
      if (b !== null) {
        const hz = midiHz(this.note(m, b, chord) - 12);
        this.tone(bus, t, hz, hz, stepDur * 1.9, m.bassVol, "triangle");
      }
      const a = m.arp[s];
      if (a !== null) {
        const hz = midiHz(this.note(m, a, chord) + 12);
        this.tone(bus, t, hz, hz, stepDur * 2.6, m.arpVol, "sine");
      }
      const l = m.lead[bar][s];
      if (l !== null) {
        const hz = midiHz(this.note(m, l) + 12);
        this.tone(bus, t, hz, hz, stepDur * 3.2, m.leadVol, m.leadWave, 0.008);
        if (m.leadWave === "sine") this.tone(bus, t, hz * 2, hz * 2, stepDur * 1.6, m.leadVol * 0.3, "sine");
      }
      if (m.kick.includes(s)) this.tone(bus, t, 150, 44, 0.16, 0.34, "sine");
      if (m.snare.includes(s)) {
        this.noise(bus, t, 0.12, 0.16, 1900, 900, "bandpass", 0.8);
        this.tone(bus, t, 210, 150, 0.07, 0.1, "triangle");
      }
      if (m.hat.includes(s)) this.noise(bus, t, 0.03, s % 4 === 2 ? 0.05 : 0.03, 8000, 8000, "highpass");
      this.step += 1;
      this.nextT += stepDur;
    }
  }
}
