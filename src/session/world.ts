// Stato condiviso di un dispositivo: campagna, asset, stato runtime delle mappe.
import { segs } from "../core/geometry.ts";
import type { AssetSet, AssetStore, Campagna, Mappa, PG, Role, Token, Wall } from "../core/types.ts";
import { emptyCampagna, clone } from "../core/index.ts";

/** dati della nebbia: li crea e li legge solo il motore di rendering */
export interface FogData { [k: string]: unknown }

export interface MapState {
  id: string;
  m: Mappa;
  tokens: Token[];
  /** porta i chiusa? */
  doors: boolean[];
  /** luce i accesa? */
  luci: boolean[];
  fog: FogData | null;
  img: CanvasImageSource | null;
  video: HTMLVideoElement | null;
  audio: HTMLAudioElement | null;
  /** zone esplorate già ripristinate dal salvataggio locale (DM) */
  expRest?: boolean;
}

/** porta del motore di nebbia: il browser usa i canvas, i test uno stub */
export interface FogPort {
  recompute(s: MapState): void;
  /** zone esplorate come data URL (null se la mappa non ha nebbia) */
  expURL(s: MapState): string | null;
  loadExp(s: MapState, url: string | null, cb?: () => void): void;
  reset(s: MapState): void;
  isVis(s: MapState, x: number, y: number): boolean;
  isExp(s: MapState, x: number, y: number): boolean;
}

export const noFog: FogPort = {
  recompute() {}, expURL: () => null, loadExp: (_s, _u, cb) => cb?.(), reset() {},
  isVis: () => true, isExp: () => true,
};

type Listener = () => void;

export class World {
  role: Role | null = null;
  C: Campagna = emptyCampagna();
  A: AssetStore = {};
  MS: Record<string, MapState> = {};
  cur: string | null = null;
  fog: FogPort = noFog;
  /** qualcosa da ridisegnare */
  dirty = true;
  private ls = new Set<Listener>();
  private ver = 0;

  /** notifica l'interfaccia (React) che lo stato è cambiato */
  emit(): void { this.ver++; this.dirty = true; this.ls.forEach((f) => f()); }
  subscribe(f: Listener): () => void { this.ls.add(f); return () => this.ls.delete(f); }
  get version(): number { return this.ver; }

  getMap(id: string | null | undefined): Mappa | undefined { return id ? this.C.mappe.find((m) => m.id === id) : undefined; }
  getPG(id: string | null | undefined): PG | undefined { return id ? this.C.pg.find((p) => p.id === id) : undefined; }

  /** stato runtime della mappa (in preparazione i token sono quelli della mappa, in sessione una copia) */
  ms(id: string | null | undefined): MapState | null {
    if (!id) return null;
    if (!this.MS[id]) {
      const m = this.getMap(id);
      if (!m) return null;
      this.MS[id] = {
        id, m,
        tokens: this.role === "prep" ? (m.tokens = m.tokens || []) : clone(m.tokens || []),
        doors: (m.doors || []).map((d) => d.closed),
        luci: (m.luci || []).map((l) => l.on !== false),
        fog: null, img: null, video: null, audio: null,
      };
    }
    return this.MS[id];
  }
  resetMS(id: string): void {
    const s = this.MS[id];
    if (s) { s.video?.pause(); s.audio?.pause(); }
    delete this.MS[id];
  }
  get curMS(): MapState | null { return this.cur ? this.MS[this.cur] || null : null; }

  /** muri + porte chiuse + bordi */
  segs(s: MapState): Wall[] { return segs(s.m, s.doors); }

  /** chiave degli asset della versione attiva */
  verKey(m: Mappa | undefined): string {
    return m && m.ver && (m.versioni || []).some((v) => v.id === m.ver) ? m.id + "~" + m.ver : m ? m.id : "";
  }
  /** asset della versione attiva; l'audio, se manca, viene dalla base */
  AA(id: string): AssetSet {
    const m = this.getMap(id);
    const k = this.verKey(m);
    const a = this.A[k] || {};
    if (k === id) return a;
    const b = this.A[id] || {};
    return { full: a.full, light: a.light, video: a.video, audio: a.audio || b.audio };
  }
}
