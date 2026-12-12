// เสียงทั้งหมดสังเคราะห์ด้วย Web Audio API (ไม่ต้องโหลดไฟล์เสียง)
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
let volume = 0.8;

export const setSoundEnabled = (v: boolean) => {
  enabled = v;
};
export const setVolume = (v: number) => {
  volume = v;
  if (master) master.gain.value = v;
};

function ac() {
  if (!enabled || typeof window === "undefined") return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function env(c: AudioContext, start: number, attack: number, dur: number, vol: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  g.connect(master!);
  return g;
}

function tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, attack = 0.005) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  osc.connect(env(c, t, attack, dur, vol));
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noiseBurst(at: number, dur: number, vol: number, filter: BiquadFilterType, freq: number, q = 1) {
  const c = ac();
  if (!c || !noise) return null;
  const t = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f).connect(env(c, t, 0.01, dur, vol));
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
  return { f, t };
}

/** เสียงวูบตอนเริ่มหมุน */
export function spinStart() {
  const b = noiseBurst(0, 0.6, 0.35, "bandpass", 300, 2);
  if (b) b.f.frequency.exponentialRampToValueAtTime(3000, b.t + 0.5);
  tone(220, 0, 0.4, "sine", 0.15, 0.05);
}

/** เสียงติ๊กของวงล้อ: แผนกเสียงต่ำ ชื่อเสียงสูง */
export function tick(kind: "dept" | "name" = "dept") {
  if (kind === "dept") {
    tone(520, 0, 0.06, "triangle", 0.22);
    noiseBurst(0, 0.03, 0.08, "highpass", 2000);
  } else {
    tone(1250, 0, 0.04, "square", 0.05);
    tone(2500, 0, 0.03, "sine", 0.06);
  }
}

/** เสียงระฆังตอนวงล้อหยุด */
export function lock() {
  tone(110, 0, 0.35, "sine", 0.5, 0.002);
  noiseBurst(0, 0.12, 0.2, "lowpass", 400);
  tone(880, 0.02, 1.4, "sine", 0.25);
  tone(1320, 0.02, 1.0, "sine", 0.12);
  tone(1760, 0.02, 0.7, "sine", 0.06);
}

/** แตรประกาศผล + เสียงปรบมือ */
export function fanfare() {
  const c = ac();
  if (!c) return;
  const brass = (f: number, at: number, dur: number, vol: number) => {
    const t = c.currentTime + at;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(800, t);
    lp.frequency.linearRampToValueAtTime(3500, t + 0.08);
    lp.connect(env(c, t, 0.03, dur, vol));
    for (const detune of [-8, 8]) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  };
  // ตะ-ตะ-ตะ-ต้าาา
  [523.25, 523.25, 523.25].forEach((f, i) => brass(f, i * 0.13, 0.12, 0.12));
  brass(698.46, 0.42, 0.35, 0.14);
  brass(587.33, 0.8, 0.2, 0.12);
  [523.25, 659.25, 783.99, 1046.5].forEach((f) => brass(f, 1.05, 1.6, 0.08));
  // กลองทิมปานี
  [0, 0.42, 1.05].forEach((at) => tone(65, at, 0.6, "sine", 0.5, 0.003));
  // ฉาบ
  noiseBurst(1.05, 1.8, 0.18, "highpass", 6000);
  // เสียงปรบมือ: เสียงตบมือสั้น ๆ แบบสุ่มนาน ~3 วินาที
  for (let i = 0; i < 140; i++) {
    const at = 1.1 + Math.random() * 3 * Math.sqrt(Math.random());
    noiseBurst(at, 0.05 + Math.random() * 0.04, 0.08 + Math.random() * 0.1, "bandpass", 1000 + Math.random() * 1500, 0.8);
  }
}

/** ทดลองเสียงในหน้าตั้งค่า */
export function preview() {
  spinStart();
  [0.3, 0.45, 0.6, 0.8].forEach((at, i) => setTimeout(() => tick(i % 2 ? "name" : "dept"), at * 1000));
  setTimeout(lock, 1100);
}
