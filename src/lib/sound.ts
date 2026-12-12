let ctx: AudioContext | null = null;
let enabled = true;

export const setSoundEnabled = (v: boolean) => {
  enabled = v;
};

function ac() {
  if (!enabled || typeof window === "undefined") return null;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number) {
  const c = ac();
  if (!c) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t = c.currentTime + start;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

/** เสียงติ๊กระหว่างหมุน */
export const tick = () => tone(900 + Math.random() * 400, 0, 0.05, "square", 0.04);

/** เสียงล็อกผล */
export const lock = () => {
  tone(180, 0, 0.35, "sine", 0.35);
  tone(660, 0, 0.25, "triangle", 0.15);
};

/** เสียงแตรประกาศผล */
export const fanfare = () => {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => tone(f, i * 0.12, 0.3, "triangle", 0.18));
  [523.25, 659.25, 783.99, 1046.5].forEach((f) => tone(f, 0.55, 1.2, "sawtooth", 0.05));
  tone(1046.5, 0.55, 1.2, "triangle", 0.15);
};
