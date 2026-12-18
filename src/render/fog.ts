// Nebbia su canvas: visibilità attuale (vis), zone esplorate (exp), luce di fuochi e torce (lit),
// composizione finale (comp). Risoluzione FR pixel per casella. Porting di recompute/ensureFog.
import { visPoly } from "../core/geometry.ts";
import { raggio } from "../core/tokens.ts";
import type { FogPort, MapState, World } from "../session/world.ts";

export const FR = 12;
/** torcia/lanterna: 8 caselle (6 m luce intensa + 6 m fioca) */
export const TORCIA = 8;

interface Fog {
  exp: HTMLCanvasElement; vis: HTMLCanvasElement; comp: HTMLCanvasElement;
  lit: HTMLCanvasElement; tmp: HTMLCanvasElement; mask: HTMLCanvasElement;
  data: Uint8ClampedArray | null; edata: Uint8ClampedArray | null;
}
const F = (s: MapState): Fog | null => s.fog as unknown as Fog | null;

type Ctx = CanvasRenderingContext2D;
const ctx2 = (c: HTMLCanvasElement): Ctx => c.getContext("2d", { willReadFrequently: true }) as Ctx;
const fillPoly = (g: Ctx, poly: [number, number][]) => {
  g.beginPath();
  poly.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.closePath();
  g.fill();
};

export class CanvasFog implements FogPort {
  w: World;
  constructor(w: World) { this.w = w; }

  private ensure(s: MapState): Fog {
    if (!s.fog) {
      const W = Math.ceil(s.m.w * FR), H = Math.ceil(s.m.h * FR);
      const mk = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
      const f: Fog = { exp: mk(), vis: mk(), comp: mk(), lit: mk(), tmp: mk(), mask: mk(), data: null, edata: null };
      s.fog = f as unknown as MapState["fog"];
    }
    return F(s)!;
  }

  /** fuochi accesi + torce dei token (quelle dei token nascosti le vede solo il DM) */
  private fuochi(s: MapState): [number, number, number][] {
    const L: [number, number, number][] = [];
    (s.m.luci || []).forEach((l, i) => { if (s.luci[i]) L.push([l.x, l.y, l.r]); });
    const gm = this.w.role === "dm" || this.w.role === "prep";
    s.tokens.forEach((t) => { if (t.torcia && !(t.hidden && !gm)) L.push([t.x, t.y, TORCIA]); });
    return L;
  }

  recompute(s: MapState): void {
    if (!s || !s.m.fog) { this.w.dirty = true; return; }
    const f = this.ensure(s), sg = this.w.segs(s), C = this.w.C;
    const v = ctx2(f.vis);
    v.setTransform(1, 0, 0, 1, 0, 0); v.clearRect(0, 0, f.vis.width, f.vis.height);
    v.setTransform(FR, 0, 0, FR, 0, 0); v.fillStyle = "#fff";
    if (!s.m.buio) {
      for (const t of s.tokens) {
        if (t.kind !== "pg") continue;
        const r = raggio(C, s.m, t), poly = visPoly(t.x, t.y, sg);
        v.save();
        if (r > 0) { v.beginPath(); v.arc(t.x, t.y, r, 0, 7); v.clip(); }
        fillPoly(v, poly);
        v.restore();
      }
    } else {
      // buio: zone illuminate da fuochi e torce (con le ombre dei muri) + scurovisione di ogni PG
      const l = ctx2(f.lit);
      l.setTransform(1, 0, 0, 1, 0, 0); l.clearRect(0, 0, f.lit.width, f.lit.height); l.setTransform(FR, 0, 0, FR, 0, 0); l.fillStyle = "#fff";
      for (const [x, y, r] of this.fuochi(s)) { l.save(); l.beginPath(); l.arc(x, y, r, 0, 7); l.clip(); fillPoly(l, visPoly(x, y, sg)); l.restore(); }
      const tm = ctx2(f.tmp), mk = ctx2(f.mask);
      for (const t of s.tokens) {
        if (t.kind !== "pg") continue;
        const r = raggio(C, s.m, t);
        mk.setTransform(1, 0, 0, 1, 0, 0); mk.clearRect(0, 0, f.mask.width, f.mask.height); mk.drawImage(f.lit, 0, 0);
        if (r > 0) { mk.setTransform(FR, 0, 0, FR, 0, 0); mk.fillStyle = "#fff"; mk.beginPath(); mk.arc(t.x, t.y, r, 0, 7); mk.fill(); }
        tm.setTransform(1, 0, 0, 1, 0, 0); tm.globalCompositeOperation = "source-over"; tm.clearRect(0, 0, f.tmp.width, f.tmp.height);
        tm.setTransform(FR, 0, 0, FR, 0, 0); tm.fillStyle = "#fff"; fillPoly(tm, visPoly(t.x, t.y, sg));
        tm.setTransform(1, 0, 0, 1, 0, 0); tm.globalCompositeOperation = "destination-in"; tm.drawImage(f.mask, 0, 0); tm.globalCompositeOperation = "source-over";
        v.setTransform(1, 0, 0, 1, 0, 0); v.drawImage(f.tmp, 0, 0);
      }
    }
    v.setTransform(1, 0, 0, 1, 0, 0);
    f.data = v.getImageData(0, 0, f.vis.width, f.vis.height).data;
    const ec = ctx2(f.exp);
    ec.drawImage(f.vis, 0, 0);
    f.edata = ec.getImageData(0, 0, f.exp.width, f.exp.height).data;
    const c = ctx2(f.comp);
    c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.fillStyle = "#000"; c.fillRect(0, 0, f.comp.width, f.comp.height);
    c.globalCompositeOperation = "destination-out"; c.globalAlpha = 0.45; c.drawImage(f.exp, 0, 0); c.globalAlpha = 1; c.drawImage(f.vis, 0, 0);
    c.globalCompositeOperation = "source-over";
    this.w.dirty = true;
  }

  private hit(s: MapState, x: number, y: number, which: "data" | "edata"): boolean {
    if (!s.m.fog) return true;
    const f = F(s);
    const d = f && f[which];
    if (!f || !d) return false;
    const W = f.vis.width, px = Math.floor(x * FR), py = Math.floor(y * FR);
    if (px < 0 || py < 0 || px >= W || py >= f.vis.height) return false;
    return d[(py * W + px) * 4 + 3] > 0;
  }
  isVis(s: MapState, x: number, y: number): boolean { return this.hit(s, x, y, "data"); }
  isExp(s: MapState, x: number, y: number): boolean { return this.hit(s, x, y, "edata"); }

  reset(s: MapState): void {
    const f = F(s);
    if (f) ctx2(f.exp).clearRect(0, 0, f.exp.width, f.exp.height);
    this.recompute(s);
  }
  expURL(s: MapState): string | null { const f = F(s); return f ? f.exp.toDataURL() : null; }
  loadExp(s: MapState, url: string | null, cb?: () => void): void {
    if (!url || !s.m.fog) { this.recompute(s); cb?.(); return; }
    const f = this.ensure(s);
    const im = new Image();
    im.onload = () => {
      const c = ctx2(f.exp);
      c.clearRect(0, 0, f.exp.width, f.exp.height);
      c.drawImage(im, 0, 0, f.exp.width, f.exp.height);
      this.recompute(s);
      cb?.();
    };
    im.src = url;
  }
  /** immagine composta da disegnare sopra la mappa */
  comp(s: MapState): HTMLCanvasElement | null { return F(s)?.comp || null; }
}
