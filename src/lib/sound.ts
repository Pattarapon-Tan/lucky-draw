// เสียงเริ่มต้นสังเคราะห์ด้วย Web Audio API และเปลี่ยนเป็นไฟล์เสียงที่อัปโหลดได้ทีละจังหวะ
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
let volume = 0.8;

export type SlotKey = "start" | "loop" | "tickDept" | "tickName" | "lock" | "win";
/** source: "builtin" = เสียงเริ่มต้น, "none" = ปิด, อื่น ๆ = id ของเสียงที่อัปโหลด */
export type SlotConfig = { source: string; volume: number };

export const SLOTS: { key: SlotKey; label: string; hint: string; builtin: boolean }[] = [
  { key: "start", label: "เริ่มหมุน", hint: "ดังครั้งเดียวตอนกดเริ่มสุ่ม", builtin: true },
  { key: "loop", label: "เพลงระหว่างหมุน", hint: "เล่นวนจนกว่าชื่อจะหยุด", builtin: true },
  { key: "tickDept", label: "ติ๊กวงล้อแผนก", hint: "ดังทุกครั้งที่แผนกเปลี่ยน", builtin: true },
  { key: "tickName", label: "ติ๊กวงล้อชื่อ", hint: "ดังทุกครั้งที่ชื่อเปลี่ยน (หลังแผนกหยุด)", builtin: true },
  { key: "lock", label: "วงล้อหยุด", hint: "ดังตอนแผนกหยุดและชื่อหยุด", builtin: true },
  { key: "win", label: "ประกาศผู้โชคดี", hint: "ดังตอนขึ้นประกาศเต็ม", builtin: true },
];

export const DEFAULT_SLOTS: Record<SlotKey, SlotConfig> = {
  start: { source: "builtin", volume: 1 },
  loop: { source: "none", volume: 0.6 },
  tickDept: { source: "builtin", volume: 1 },
  tickName: { source: "builtin", volume: 1 },
  lock: { source: "builtin", volume: 1 },
  win: { source: "builtin", volume: 1 },
};

let slots: Record<SlotKey, SlotConfig> = DEFAULT_SLOTS;
let urls: Record<string, string> = {};
const slotGains = new Map<SlotKey, GainNode>();
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let out: AudioNode | null = null; // ปลายทางของเสียงสังเคราะห์ที่กำลังเล่น
let loopNode: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
let builtinLoop: { timer: ReturnType<typeof setInterval>; gain: GainNode } | null = null;
let loopToken = 0; // กันเพลงที่โหลดเสร็จช้ากว่าการสั่งหยุด

/** ตั้งค่าเสียงแต่ละจังหวะ และ url ของเสียงที่อัปโหลด (id -> url) */
export function configureSounds(cfg: Record<SlotKey, SlotConfig>, soundUrls: Record<string, string>) {
  slots = cfg;
  urls = soundUrls;
  for (const [k, g] of slotGains) g.gain.value = cfg[k]?.volume ?? 1;
  // โหลดไฟล์ไว้ล่วงหน้า
  for (const c of Object.values(cfg)) if (urls[c.source]) void loadBuffer(urls[c.source]);
}

function loadBuffer(url: string) {
  const c = ac();
  if (!c) return Promise.resolve(null);
  let p = buffers.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => c.decodeAudioData(b))
      .catch(() => null);
    buffers.set(url, p);
  }
  return p;
}

function slotGain(key: SlotKey) {
  const c = ac()!;
  let g = slotGains.get(key);
  if (!g) {
    g = c.createGain();
    g.connect(master!);
    slotGains.set(key, g);
  }
  g.gain.value = slots[key]?.volume ?? 1;
  return g;
}

/** เล่นเสียงของจังหวะนั้นตามที่ตั้งค่าไว้ */
function play(key: SlotKey, builtin: () => void) {
  const c = ac();
  if (!c) return;
  const src = slots[key]?.source ?? "builtin";
  if (src === "none") return;
  // เสียงที่อัปโหลดถูกลบไปแล้ว → กลับไปใช้เสียงเริ่มต้น
  if (src === "builtin" || !urls[src]) {
    out = slotGain(key);
    builtin();
    out = null;
    return;
  }
  const g = slotGain(key);
  void loadBuffer(urls[src]).then((buf) => {
    if (!buf) return;
    const node = c.createBufferSource();
    node.buffer = buf;
    node.connect(g);
    node.start();
  });
}

/** เริ่มเพลงระหว่างหมุน (ถ้าตั้งไว้) */
export function startLoop() {
  stopLoop(0);
  const c = ac();
  const src = slots.loop?.source ?? "none";
  if (!c || src === "none") return;
  if (src === "builtin" || !urls[src]) return startBuiltinLoop(c);
  const token = ++loopToken;
  void loadBuffer(urls[src]).then((buf) => {
    if (!buf || loopNode || token !== loopToken) return;
    const gain = c.createGain();
    gain.gain.value = 1;
    gain.connect(slotGain("loop"));
    const node = c.createBufferSource();
    node.buffer = buf;
    node.loop = true;
    node.connect(gain);
    node.start();
    loopNode = { src: node, gain };
  });
}

/** เพลงในตัว: กลองรัว + เบสเต้นเป็นจังหวะ 16 ส่วน (130 BPM) */
function startBuiltinLoop(c: AudioContext) {
  const gain = c.createGain();
  gain.connect(slotGain("loop"));
  const bass = [110, 110, 130.81, 146.83]; // A A C D
  let i = 0;
  const step = () => {
    out = gain;
    const n = i % 16;
    noiseBurst(0, 0.07, n % 4 === 0 ? 0.14 : 0.07, "highpass", 2500); // กลองแสนร์รัว
    if (n % 4 === 0) {
      tone(55, 0, 0.18, "sine", 0.45); // กลองเบส
      tone(bass[(i >> 4) % 4], 0, 0.22, "sawtooth", 0.06, 0.01);
    }
    if (n === 8) tone(bass[(i >> 4) % 4] * 2, 0, 0.15, "triangle", 0.08);
    out = null;
    i++;
  };
  step();
  builtinLoop = { timer: setInterval(step, 60000 / 130 / 4), gain };
}

/** หยุดเพลงระหว่างหมุนแบบค่อย ๆ เบาลง */
export function stopLoop(fadeSec = 0.8) {
  loopToken++;
  if (!ctx) return;
  if (builtinLoop) {
    const { timer, gain } = builtinLoop;
    builtinLoop = null;
    clearInterval(timer);
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
    setTimeout(() => gain.disconnect(), (fadeSec + 0.5) * 1000);
  }
  if (!loopNode) return;
  const { src, gain } = loopNode;
  loopNode = null;
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
  src.stop(t + fadeSec + 0.05);
}

/** ทดลองเล่นเสียงของจังหวะเดียว */
export function previewSlot(key: SlotKey) {
  if (key === "loop") {
    startLoop();
    setTimeout(() => stopLoop(), 4000);
    return;
  }
  ({ start: spinStart, tickDept: () => tick("dept"), tickName: () => tick("name"), lock, win: fanfare } as const)[key]();
}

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
  g.connect(out ?? master!);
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
  play("start", builtinStart);
}
function builtinStart() {
  const b = noiseBurst(0, 0.6, 0.35, "bandpass", 300, 2);
  if (b) b.f.frequency.exponentialRampToValueAtTime(3000, b.t + 0.5);
  tone(220, 0, 0.4, "sine", 0.15, 0.05);
}

/** เสียงติ๊กของวงล้อ: แผนกเสียงต่ำ ชื่อเสียงสูง */
export function tick(kind: "dept" | "name" = "dept") {
  play(kind === "dept" ? "tickDept" : "tickName", () => builtinTick(kind));
}
function builtinTick(kind: "dept" | "name") {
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
  play("lock", builtinLock);
}
function builtinLock() {
  tone(110, 0, 0.35, "sine", 0.5, 0.002);
  noiseBurst(0, 0.12, 0.2, "lowpass", 400);
  tone(880, 0.02, 1.4, "sine", 0.25);
  tone(1320, 0.02, 1.0, "sine", 0.12);
  tone(1760, 0.02, 0.7, "sine", 0.06);
}

/** แตรประกาศผล + เสียงปรบมือ */
export function fanfare() {
  play("win", builtinFanfare);
}
function builtinFanfare() {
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
