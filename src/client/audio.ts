// Sons e música sintetizados na hora com WebAudio.
let ac: AudioContext | null = null, out: GainNode, on = true, step = 0, mood = 'vila';
export function unlock() {
  try {
    if (!ac) { ac = new AudioContext(); out = ac.createGain(); out.gain.value = on ? 0.5 : 0; out.connect(ac.destination); setInterval(music, 230); }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  } catch { /* sem áudio, o jogo segue */ }
}
export const setSound = (v: boolean) => { on = v; if (ac) out.gain.value = v ? 0.5 : 0; };
export const setMood = (m: string) => { mood = m; };
function tone(f: number, to: number, d: number, type: OscillatorType, vol: number, delay = 0) {
  if (!ac || !on || ac.state !== 'running') return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.02);
}
let nb: AudioBuffer | null = null;
function noise(d: number, freq: number, vol: number) {
  if (!ac || !on || ac.state !== 'running') return;
  if (!nb) { nb = ac.createBuffer(1, ac.sampleRate / 2, ac.sampleRate); const b = nb.getChannelData(0); for (let i = 0; i < b.length; i++) b[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = nb; f.type = 'bandpass'; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + d);
}
const SFX: Record<string, () => void> = {
  swing: () => noise(0.12, 2200, 0.25), hit: () => { noise(0.09, 700, 0.4); tone(190, 80, 0.09, 'square', 0.08); }, hurt: () => { tone(230, 70, 0.22, 'sawtooth', 0.16); noise(0.1, 400, 0.3); },
  die: () => { tone(320, 50, 0.3, 'square', 0.09); noise(0.2, 500, 0.25); }, dash: () => noise(0.18, 1100, 0.25), skill: () => { tone(300, 900, 0.25, 'triangle', 0.2); noise(0.2, 1500, 0.2); },
  boom: () => { noise(0.4, 180, 0.9); tone(120, 35, 0.4, 'sine', 0.4); }, blast: () => { noise(0.35, 150, 0.8); tone(100, 35, 0.3, 'sine', 0.35); },
  heal: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 'sine', 0.12, i * 0.06)), level: () => [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.18, i * 0.09)),
  coin: () => { tone(990, 990, 0.07, 'square', 0.05); tone(1320, 1320, 0.16, 'square', 0.05, 0.06); }, forge: () => { tone(1800, 1500, 0.3, 'triangle', 0.14); noise(0.06, 4000, 0.4); },
  herb: () => [784, 988, 1175].forEach((f, i) => tone(f, f, 0.18, 'sine', 0.12, i * 0.05)), chest: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.25, 'triangle', 0.15, i * 0.08)),
  quest: () => [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.4, 'triangle', 0.17, i * 0.12)), throw: () => noise(0.14, 1600, 0.15), cast: () => tone(500, 160, 0.4, 'sawtooth', 0.09), blink: () => tone(200, 1200, 0.3, 'sine', 0.15),
};
export const sfx = (k: string) => SFX[k]?.();
/** Alaúde: melodia por passeio aleatório numa escala modal que muda com a região. */
let deg = 4;
function music() {
  if (!ac || !on || ac.state !== 'running' || document.hidden) return;
  const dark = mood === 'cripta' || mood === 'cemiterio', root = dark ? 110 : mood === 'floresta' || mood === 'acampamento' ? 130.8 : 146.8;
  const scale = dark ? [0, 1, 3, 5, 7, 8, 10] : mood === 'floresta' || mood === 'acampamento' ? [0, 2, 3, 5, 7, 9, 10] : [0, 2, 4, 5, 7, 9, 10];
  const note = (d: number) => root * 2 ** ((scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7)) / 12), s = step++ % 16, bar = Math.floor(step / 16) % 4;
  const pluck = (f: number, v: number, l: number) => { tone(f, f, l, 'triangle', v); tone(f * 2, f * 2, l * 0.4, 'sine', v * 0.35); };
  if (s % 8 === 0) pluck(note([0, 3, 4, 0][bar]) / 2, 0.11, 1.4);
  if (s % 8 === 4) pluck(note([0, 3, 4, 0][bar] + 2), 0.05, 0.9);
  if (Math.random() < (dark ? 0.2 : [0.9, 0.15, 0.5, 0.3][s % 4])) { deg += Math.floor(Math.random() * 5) - 2; if (deg > 11) deg = 9; if (deg < 3) deg = 5; if (s === 0) deg = [7, 5, 8, 4][bar]; pluck(note(deg), 0.07, 0.6); }
}
