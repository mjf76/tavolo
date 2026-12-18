// Audio solo sul tavolo: parte muto (regola dei browser), si sblocca col primo tasto o tocco.
// Effetti sonori sintetizzati con WebAudio: nessun file, nessuna licenza.
import type { Client } from "../session/client.ts";
import type { MapState } from "../session/world.ts";

export const SFXL: [string, string, string][] = [
  ["guarigione", "✨", "Guarigione / benedizione"],
  ["esplosione", "💥", "Esplosione"],
  ["tuono", "⚡", "Fulmine / tuono"],
  ["spada", "⚔️", "Colpo di spada"],
  ["ruggito", "🐉", "Ruggito"],
];

type V = HTMLVideoElement & { mozHasAudio?: boolean; webkitAudioDecodedByteCount?: number; audioTracks?: { length: number } };
const hasSound = (s: MapState | null) =>
  !!(s && (s.audio || (s.video && ((s.video as V).mozHasAudio || ((s.video as V).webkitAudioDecodedByteCount || 0) > 0 || ((s.video as V).audioTracks && (s.video as V).audioTracks!.length)))));

export class TableAudio {
  ok = false;
  /** il suggerimento "premi OK" va mostrato */
  hint = false;
  private AC: AudioContext | null = null;
  private OUT: DynamicsCompressorNode | null = null;
  cl: Client;
  onHint: (on: boolean) => void;
  constructor(cl: Client, onHint: (on: boolean) => void) {
    this.cl = cl; this.onHint = onHint;
    const unlock = () => { if (this.ok) return; this.ok = true; try { this.ac(); } catch { /* niente audio */ } this.apply(); };
    addEventListener("keydown", unlock);
    addEventListener("pointerdown", unlock);
  }
  private setHint(on: boolean) { if (on !== this.hint) { this.hint = on; this.onHint(on); } }

  apply(): void {
    const w = this.cl.w, s = w.curMS, play = this.cl.audioOn && this.ok, ov = this.cl.atmoSel;
    Object.entries(this.cl.ATMO).forEach(([k, a]) => { if (k === ov && play) a.play().catch(() => {}); else a.pause(); });
    Object.values(w.MS).forEach((x) => { if ((x !== s || ov) && x.audio) x.audio.pause(); });
    if (ov) { if (s && s.video) s.video.muted = true; this.setHint(!this.ok && this.cl.audioOn && ov !== "off"); return; }
    if (!s) return;
    if (s.audio) { if (s.video) s.video.muted = true; if (play) s.audio.play().catch(() => {}); else s.audio.pause(); }
    else if (s.video) s.video.muted = !play;
    this.setHint(!this.ok && this.cl.audioOn && hasSound(s));
  }

  private ac(): AudioContext {
    if (!this.AC) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.AC = new Ctor();
      this.OUT = this.AC.createDynamicsCompressor();
      this.OUT.connect(this.AC.destination);
    }
    if (this.AC.state === "suspended") void this.AC.resume();
    return this.AC;
  }

  sfx(k: string): void {
    if (!this.ok) { this.setHint(true); return; }
    try { const c = this.ac(); const f = SFX[k]; if (f) f(c, c.currentTime + 0.02, this.OUT!); } catch { /* niente audio */ }
  }
}

// ---------------- sintesi ----------------
function nbuf(c: AudioContext, dur: number) {
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function env(g: GainNode, t0: number, a: number, pk: number, dec: number) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(pk, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec);
}
function tone(c: AudioContext, out: AudioNode, type: OscillatorType, f: number, t: number, a: number, pk: number, dec: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = f; env(g, t, a, pk, dec);
  o.connect(g).connect(out); o.start(t); o.stop(t + a + dec + 0.05);
}
function noise(c: AudioContext, out: AudioNode, t: number, dur: number, ftype: BiquadFilterType, f0: number, f1: number | null, a: number, pk: number, dec: number, q?: number) {
  const n = c.createBufferSource(); n.buffer = nbuf(c, dur);
  const f = c.createBiquadFilter(); f.type = ftype; f.Q.value = q || 0.7;
  f.frequency.setValueAtTime(f0, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain(); env(g, t, a, pk, dec);
  n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + dur);
}
const SFX: Record<string, (c: AudioContext, t: number, out: AudioNode) => void> = {
  guarigione(c, t, out) {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
      tone(c, out, "sine", f, t + i * 0.11, 0.04, 0.16, 2.2);
      tone(c, out, "sine", f * 2.001, t + i * 0.11, 0.04, 0.04, 1.4);
    });
    noise(c, out, t, 2.5, "highpass", 6000, 9000, 0.6, 0.03, 1.8);
  },
  esplosione(c, t, out) {
    noise(c, out, t, 2.6, "lowpass", 4000, 60, 0.008, 1.2, 2.4);
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.2);
    env(g, t, 0.01, 1, 1.4); o.connect(g).connect(out); o.start(t); o.stop(t + 1.6);
  },
  tuono(c, t, out) {
    [0, 0.06, 0.15].forEach((dt) => noise(c, out, t + dt, 0.25, "highpass", 2500, null, 0.002, 0.9, 0.18));
    noise(c, out, t + 0.1, 3.5, "lowpass", 900, 70, 0.25, 0.9, 3.1);
  },
  spada(c, t, out) {
    [1870, 2710, 4130, 5600].forEach((f, i) => tone(c, out, i % 2 ? "triangle" : "sine", f, t, 0.002, 0.25 / (i + 1), 0.9 - i * 0.12));
    noise(c, out, t, 0.15, "bandpass", 3500, null, 0.001, 0.6, 0.12, 3);
  },
  ruggito(c, t, out) {
    const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(95, t); o.frequency.linearRampToValueAtTime(70, t + 2);
    l.frequency.value = 7; lg.gain.value = 9; l.connect(lg).connect(o.frequency);
    f.type = "lowpass"; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(900, t + 0.6); f.frequency.linearRampToValueAtTime(250, t + 2.2);
    env(g, t, 0.25, 0.8, 2);
    o.connect(f).connect(g).connect(out); o.start(t); l.start(t); o.stop(t + 2.4); l.stop(t + 2.4);
    noise(c, out, t, 2.3, "lowpass", 700, 200, 0.3, 0.25, 1.9);
  },
};
