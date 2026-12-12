// เสียงเริ่มต้นสังเคราะห์ด้วย Web Audio API และเปลี่ยนเป็นไฟล์เสียงที่อัปโหลดได้ทีละจังหวะ
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
let volume = 0.8;

export type SlotKey = "start" | "loop" | "tickDept" | "tickName" | "lock" | "win";
/** source: id ของเสียงในตัว ("builtin" = แบบแรก, "b:..." = แบบอื่น), "none" = ปิด, อื่น ๆ = id ของเสียงที่อัปโหลด */
export type SlotConfig = { source: string; volume: number };

export const SLOTS: { key: SlotKey; label: string; hint: string }[] = [
  { key: "start", label: "เริ่มหมุน", hint: "ดังครั้งเดียวตอนกดเริ่มสุ่ม" },
  { key: "loop", label: "เพลงระหว่างหมุน", hint: "เล่นวนจนกว่าชื่อจะหยุด" },
  { key: "tickDept", label: "ติ๊กวงล้อแผนก", hint: "ดังทุกครั้งที่แผนกเปลี่ยน" },
  { key: "tickName", label: "ติ๊กวงล้อชื่อ", hint: "ดังทุกครั้งที่ชื่อเปลี่ยน (หลังแผนกหยุด)" },
  { key: "lock", label: "วงล้อหยุด", hint: "ดังตอนแผนกหยุดและชื่อหยุด" },
  { key: "win", label: "ประกาศผู้โชคดี", hint: "ดังตอนขึ้นประกาศเต็ม" },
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
function play(key: Exclude<SlotKey, "loop">) {
  const c = ac();
  if (!c) return;
  const src = slots[key]?.source ?? "builtin";
  if (src === "none") return;
  const list = PRESETS[key];
  // เสียงในตัว หรือเสียงที่อัปโหลดถูกลบไปแล้ว → ใช้เสียงในตัว
  if (!urls[src]) {
    out = slotGain(key);
    (list.find((x) => x.id === src) ?? list[0]).play();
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
  if (!urls[src]) return startBuiltinLoop(c, LOOPS.find((x) => x.id === src) ?? LOOPS[0]);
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

function startBuiltinLoop(c: AudioContext, loop: LoopPreset) {
  const gain = c.createGain();
  gain.connect(slotGain("loop"));
  let i = 0;
  const step = () => {
    out = gain;
    loop.step(i++);
    out = null;
  };
  step();
  builtinLoop = { timer: setInterval(step, 60000 / loop.bpm / 4), gain };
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

/* ---------- ตัวช่วยสังเคราะห์เสียง ---------- */

/** เสียงไล่ระดับความถี่ (ขึ้นหรือลง) */
function sweep(f0: number, f1: number, at: number, dur: number, type: OscillatorType, vol: number) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + at;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
  osc.connect(env(c, t, 0.005, dur, vol));
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

/** เสียงแตรทองเหลือง (sawtooth สองตัวเพี้ยนนิดหน่อย + ฟิลเตอร์เปิดออก) */
function brass(f: number, at: number, dur: number, vol: number) {
  const c = ac();
  if (!c) return;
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
}

/** เสียงปรบมือ: เสียงตบมือสั้น ๆ แบบสุ่ม */
function applause(at: number, seconds: number, claps: number) {
  for (let i = 0; i < claps; i++) {
    const t = at + Math.random() * seconds * Math.sqrt(Math.random());
    noiseBurst(t, 0.05 + Math.random() * 0.04, 0.08 + Math.random() * 0.1, "bandpass", 1000 + Math.random() * 1500, 0.8);
  }
}

/** กลองรัว (สแนร์ถี่ ๆ ค่อย ๆ ดังขึ้น) */
function snareRoll(at: number, dur: number, from: number, to: number) {
  const n = Math.round(dur / 0.035);
  for (let i = 0; i < n; i++) noiseBurst(at + i * 0.035, 0.05, from + ((to - from) * i) / n, "highpass", 2200);
}

const C = { c4: 261.63, e4: 329.63, g4: 392, a4: 440, c5: 523.25, d5: 587.33, e5: 659.25, f5: 698.46, g5: 783.99, a5: 880, c6: 1046.5, e6: 1318.5, g6: 1568, c7: 2093 };

type Preset = { id: string; label: string; play: () => void };
type LoopPreset = { id: string; label: string; bpm: number; step: (i: number) => void };
type TickPreset = { id: string; label: string; play: (high: boolean) => void };

/* ---------- เริ่มหมุน ---------- */
const STARTS: Preset[] = [
  {
    id: "builtin",
    label: "วูบ",
    play: () => {
      const b = noiseBurst(0, 0.6, 0.35, "bandpass", 300, 2);
      if (b) b.f.frequency.exponentialRampToValueAtTime(3000, b.t + 0.5);
      tone(220, 0, 0.4, "sine", 0.15, 0.05);
    },
  },
  {
    id: "b:riser",
    label: "ไต่ระดับขึ้น",
    play: () => {
      sweep(180, 1400, 0, 0.9, "sawtooth", 0.07);
      sweep(90, 700, 0, 0.9, "square", 0.04);
      const b = noiseBurst(0, 0.9, 0.2, "bandpass", 500, 3);
      if (b) b.f.frequency.exponentialRampToValueAtTime(6000, b.t + 0.85);
    },
  },
  {
    id: "b:boom",
    label: "กลองตูม",
    play: () => {
      sweep(140, 45, 0, 0.5, "sine", 0.6);
      noiseBurst(0, 0.25, 0.25, "lowpass", 600);
      noiseBurst(0.18, 0.15, 0.2, "highpass", 1800);
    },
  },
  {
    id: "b:magic",
    label: "ประกายเวทมนตร์",
    play: () => [C.c6, C.e6, C.g6, C.c7, C.g6, C.c7].forEach((f, i) => tone(f, i * 0.05, 0.5, "sine", 0.12)),
  },
  {
    id: "b:go",
    label: "ปี๊บ ปี๊บ ปู๊น",
    play: () => {
      tone(C.a4, 0, 0.15, "square", 0.08);
      tone(C.a4, 0.3, 0.15, "square", 0.08);
      tone(C.a5, 0.6, 0.4, "square", 0.08);
    },
  },
];

/* ---------- เพลงระหว่างหมุน (เรียก step ทุกโน้ตตัวที่ 16) ---------- */
const LOOPS: LoopPreset[] = [
  {
    id: "builtin",
    label: "กลองรัว + เบส",
    bpm: 130,
    step: (i) => {
      const n = i % 16;
      const bass = [110, 110, 130.81, 146.83][(i >> 4) % 4];
      noiseBurst(0, 0.07, n % 4 === 0 ? 0.14 : 0.07, "highpass", 2500);
      if (n % 4 === 0) {
        tone(55, 0, 0.18, "sine", 0.45);
        tone(bass, 0, 0.22, "sawtooth", 0.06, 0.01);
      }
      if (n === 8) tone(bass * 2, 0, 0.15, "triangle", 0.08);
    },
  },
  {
    id: "b:roll",
    label: "กลองรัวล้วน",
    bpm: 190,
    step: (i) => {
      const n = i % 16;
      noiseBurst(0, 0.06, 0.07 + (n / 16) * 0.08, "highpass", 2200);
      noiseBurst(0.04, 0.05, 0.05, "highpass", 2400);
      if (n === 0) tone(60, 0, 0.3, "sine", 0.4);
    },
  },
  {
    id: "b:clock",
    label: "นาฬิกาลุ้นระทึก",
    bpm: 120,
    step: (i) => {
      const n = i % 16;
      if (n % 2 === 0) tone(n % 4 === 0 ? 1800 : 1350, 0, 0.03, "square", 0.05);
      if (n === 0 || n === 3) tone(50, 0, 0.25, "sine", 0.5); // ตุบ-ตุบ หัวใจ
      if (n === 0 && (i >> 4) % 2 === 1) tone(C.a4 / 2, 0, 1.6, "triangle", 0.05, 0.3);
    },
  },
  {
    id: "b:arcade",
    label: "อาร์เคด 8 บิต",
    bpm: 140,
    step: (i) => {
      const n = i % 16;
      const chords = [
        [C.c5, C.e5, C.g5],
        [C.a4, C.c5, C.e5],
        [C.f5 / 2, C.a4, C.c5],
        [C.g4, 493.88, C.d5],
      ];
      const ch = chords[(i >> 4) % 4];
      tone(ch[n % 3] * (n % 6 < 3 ? 1 : 2), 0, 0.08, "square", 0.045);
      if (n % 4 === 0) tone(ch[0] / 4, 0, 0.18, "triangle", 0.2);
      if (n % 4 === 2) noiseBurst(0, 0.03, 0.05, "highpass", 5000);
    },
  },
  {
    id: "b:gameshow",
    label: "เกมโชว์สนุก ๆ",
    bpm: 124,
    step: (i) => {
      const n = i % 16;
      const root = [C.c4, C.c4, 220, 196][(i >> 4) % 4];
      if (n % 4 === 0) tone(root / 2, 0, 0.15, "triangle", 0.3); // เบสเด้ง
      if (n % 4 === 2) tone(root, 0, 0.12, "triangle", 0.18);
      if (n % 8 === 4) [1, 1.26, 1.5].forEach((r) => tone(root * 2 * r, 0, 0.12, "sawtooth", 0.025)); // คอร์ดจังหวะยก
      if (n % 2 === 0) noiseBurst(0, 0.03, n % 4 === 0 ? 0.05 : 0.08, "highpass", 7000);
      if (n === 4 || n === 12) noiseBurst(0, 0.12, 0.12, "bandpass", 1800, 0.7); // ตบมือ
    },
  },
  {
    id: "b:heart",
    label: "หัวใจเต้นแรง",
    bpm: 104,
    step: (i) => {
      const n = i % 8;
      if (n === 0) tone(48, 0, 0.22, "sine", 0.6);
      if (n === 2) tone(44, 0, 0.18, "sine", 0.4);
      if (i % 32 === 0) sweep(220, 330, 0, 2.2, "sine", 0.04);
    },
  },
];

/* ---------- ติ๊กวงล้อ (high = เสียงสูงสำหรับวงล้อชื่อ) ---------- */
const TICKS: TickPreset[] = [
  {
    id: "builtin",
    label: "ติ๊ก",
    play: (high) => {
      if (!high) {
        tone(520, 0, 0.06, "triangle", 0.22);
        noiseBurst(0, 0.03, 0.08, "highpass", 2000);
      } else {
        tone(1250, 0, 0.04, "square", 0.05);
        tone(2500, 0, 0.03, "sine", 0.06);
      }
    },
  },
  {
    id: "b:wood",
    label: "เคาะไม้",
    play: (high) => {
      tone(high ? 1400 : 900, 0, 0.05, "sine", 0.3, 0.001);
      noiseBurst(0, 0.02, 0.06, "bandpass", high ? 2500 : 1600, 4);
    },
  },
  {
    id: "b:click",
    label: "คลิกกลไก",
    play: (high) => {
      noiseBurst(0, 0.012, 0.25, "highpass", high ? 5000 : 3000);
      tone(high ? 3000 : 2000, 0, 0.01, "square", 0.03, 0.001);
    },
  },
  {
    id: "b:pop",
    label: "ฟองป๊อป",
    play: (high) => sweep(high ? 700 : 350, high ? 1600 : 900, 0, 0.06, "sine", 0.25),
  },
  {
    id: "b:blip",
    label: "บี๊ปเกม",
    play: (high) => tone(high ? 990 : 660, 0, 0.05, "square", 0.05, 0.001),
  },
  {
    id: "b:chime",
    label: "กริ๊งเล็ก",
    play: (high) => {
      tone(high ? 2637 : 1760, 0, 0.12, "sine", 0.1, 0.001);
      tone(high ? 5274 : 3520, 0, 0.06, "sine", 0.03, 0.001);
    },
  },
];

/* ---------- วงล้อหยุด ---------- */
const LOCKS: Preset[] = [
  {
    id: "builtin",
    label: "ระฆัง",
    play: () => {
      tone(110, 0, 0.35, "sine", 0.5, 0.002);
      noiseBurst(0, 0.12, 0.2, "lowpass", 400);
      tone(880, 0.02, 1.4, "sine", 0.25);
      tone(1320, 0.02, 1.0, "sine", 0.12);
      tone(1760, 0.02, 0.7, "sine", 0.06);
    },
  },
  {
    id: "b:boom",
    label: "ตูมหนัก ๆ",
    play: () => {
      sweep(120, 35, 0, 0.9, "sine", 0.7);
      noiseBurst(0, 0.6, 0.3, "lowpass", 300);
      noiseBurst(0, 0.08, 0.2, "highpass", 3000);
    },
  },
  {
    id: "b:dingdong",
    label: "ติ๊ง-ต่อง",
    play: () => {
      [C.e6, C.c6].forEach((f, i) => {
        tone(f, i * 0.28, 1.0, "sine", 0.22, 0.002);
        tone(f * 2, i * 0.28, 0.4, "sine", 0.05, 0.002);
      });
    },
  },
  {
    id: "b:stab",
    label: "คอร์ดกระแทก",
    play: () => {
      [C.c4, C.e4, C.g4, C.c5].forEach((f) => brass(f, 0, 0.35, 0.09));
      tone(65, 0, 0.4, "sine", 0.5, 0.002);
    },
  },
  {
    id: "b:laser",
    label: "เลเซอร์",
    play: () => {
      sweep(1800, 180, 0, 0.35, "square", 0.08);
      sweep(1200, 120, 0.02, 0.35, "sawtooth", 0.05);
    },
  },
  {
    id: "b:coin",
    label: "เหรียญกริ๊ง",
    play: () => {
      tone(988, 0, 0.08, "square", 0.07);
      tone(1319, 0.08, 0.5, "square", 0.07);
      noiseBurst(0.05, 0.3, 0.05, "highpass", 8000);
    },
  },
];

/* ---------- ประกาศผู้โชคดี ---------- */
const WINS: Preset[] = [
  {
    id: "builtin",
    label: "แตร + ปรบมือ",
    play: () => {
      // ตะ-ตะ-ตะ-ต้าาา
      [C.c5, C.c5, C.c5].forEach((f, i) => brass(f, i * 0.13, 0.12, 0.12));
      brass(C.f5, 0.42, 0.35, 0.14);
      brass(C.d5, 0.8, 0.2, 0.12);
      [C.c5, C.e5, C.g5, C.c6].forEach((f) => brass(f, 1.05, 1.6, 0.08));
      [0, 0.42, 1.05].forEach((at) => tone(65, at, 0.6, "sine", 0.5, 0.003));
      noiseBurst(1.05, 1.8, 0.18, "highpass", 6000);
      applause(1.1, 3, 140);
    },
  },
  {
    id: "b:arcade",
    label: "จิงเกิ้ลชนะ 8 บิต",
    play: () => {
      [C.c5, C.e5, C.g5, C.c6, C.g5, C.c6].forEach((f, i) => tone(f, i * 0.09, 0.09, "square", 0.07));
      [C.c6, C.e6, C.g6].forEach((f) => tone(f, 0.6, 0.9, "square", 0.04));
      [C.c4, C.g4, C.c5].forEach((f, i) => tone(f / 2, i * 0.18, 0.18, "triangle", 0.25));
      tone(C.c4 / 2, 0.6, 0.9, "triangle", 0.25);
    },
  },
  {
    id: "b:sparkle",
    label: "ประกายวิเศษ",
    play: () => {
      const notes = [C.c6, C.e6, C.g6, C.c7, 2637, 3136];
      for (let i = 0; i < 40; i++) tone(notes[Math.floor(Math.random() * notes.length)], Math.random() * 2.2, 0.4, "sine", 0.06);
      [C.c4, C.e4, C.g4, C.c5].forEach((f) => tone(f, 0, 2.6, "triangle", 0.06, 0.4));
      sweep(400, 3000, 0, 0.6, "sine", 0.05);
    },
  },
  {
    id: "b:cheer",
    label: "ปรบมือ + เชียร์",
    play: () => {
      applause(0, 4, 220);
      sweep(1200, 2600, 0.3, 0.35, "sine", 0.06); // ผิวปาก
      sweep(2600, 1500, 0.65, 0.3, "sine", 0.05);
      const crowd = noiseBurst(0, 3.5, 0.08, "bandpass", 700, 0.6);
      if (crowd) crowd.f.frequency.linearRampToValueAtTime(1000, crowd.t + 1);
    },
  },
  {
    id: "b:triumph",
    label: "คอร์ดยิ่งใหญ่",
    play: () => {
      snareRoll(0, 0.9, 0.04, 0.14);
      [C.c4 / 2, C.c4, C.e4, C.g4, C.c5, C.e5].forEach((f) => brass(f, 0.9, 2.2, 0.06));
      tone(55, 0.9, 1.2, "sine", 0.6, 0.002);
      noiseBurst(0.9, 2.2, 0.16, "highpass", 6000);
    },
  },
  {
    id: "b:drumroll",
    label: "กลองรัว + ฉาบ",
    play: () => {
      snareRoll(0, 1.6, 0.03, 0.18);
      tone(60, 1.6, 0.6, "sine", 0.65, 0.002);
      noiseBurst(1.6, 2.5, 0.22, "highpass", 5000);
      applause(1.8, 2.5, 100);
    },
  },
];

const PRESETS: Record<Exclude<SlotKey, "loop">, Preset[]> = {
  start: STARTS,
  tickDept: TICKS.map((t) => ({ id: t.id, label: t.label, play: () => t.play(false) })),
  tickName: TICKS.map((t) => ({ id: t.id, label: t.label, play: () => t.play(true) })),
  lock: LOCKS,
  win: WINS,
};

/** รายชื่อเสียงในตัวของแต่ละจังหวะ สำหรับหน้าตั้งค่า */
export function builtinOptions(key: SlotKey): { id: string; label: string }[] {
  return (key === "loop" ? LOOPS : PRESETS[key]).map(({ id, label }) => ({ id, label }));
}

export function spinStart() {
  play("start");
}
export function tick(kind: "dept" | "name" = "dept") {
  play(kind === "dept" ? "tickDept" : "tickName");
}
export function lock() {
  play("lock");
}
export function fanfare() {
  play("win");
}

/** ทดลองเสียงในหน้าตั้งค่า */
export function preview() {
  spinStart();
  [0.3, 0.45, 0.6, 0.8].forEach((at, i) => setTimeout(() => tick(i % 2 ? "name" : "dept"), at * 1000));
  setTimeout(lock, 1100);
}
