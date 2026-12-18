// Muri, porte e linea di vista (logica pura, senza canvas).
import type { Mappa, Wall } from "./types.ts";

type Pt = [number, number];

/** segmenti che bloccano: muri + porte chiuse + bordo della mappa */
export function segs(m: Pick<Mappa, "walls" | "doors" | "w" | "h">, doorsClosed: boolean[]): Wall[] {
  const out: Wall[] = m.walls ? m.walls.slice() : [];
  (m.doors || []).forEach((d, i) => {
    if (doorsClosed[i]) out.push([d.a[0], d.a[1], d.b[0], d.b[1]]);
  });
  const W = m.w, H = m.h;
  out.push([0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]);
  return out;
}

export function raySeg(ox: number, oy: number, dx: number, dy: number, s: Wall): number | null {
  const sx = s[2] - s[0], sy = s[3] - s[1], den = dx * sy - dy * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((s[0] - ox) * sy - (s[1] - oy) * sx) / den;
  const u = ((s[0] - ox) * dy - (s[1] - oy) * dx) / den;
  return t >= 0 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}

/** poligono di visibilità da (ox, oy): raggi verso ogni estremo dei segmenti */
export function visPoly(ox: number, oy: number, sg: Wall[]): Pt[] {
  const angs: number[] = [];
  for (const s of sg)
    for (const p of [[s[0], s[1]], [s[2], s[3]]]) {
      const a = Math.atan2(p[1] - oy, p[0] - ox);
      angs.push(a - 1e-4, a, a + 1e-4);
    }
  const pts: [number, number, number][] = [];
  for (const a of angs) {
    const dx = Math.cos(a), dy = Math.sin(a);
    let b = Infinity;
    for (const s of sg) {
      const t = raySeg(ox, oy, dx, dy, s);
      if (t !== null && t < b) b = t;
    }
    if (b < Infinity) pts.push([a, ox + dx * b, oy + dy * b]);
  }
  pts.sort((p, q) => p[0] - q[0]);
  return pts.map((p) => [p[1], p[2]]);
}

/** il segmento a-b attraversa c-d? (estremi di a-b esclusi) */
export function segX(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * q[1] - r[1] * q[0];
  if (Math.abs(den) < 1e-12) return false;
  const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1;
}

/** lo spostamento in linea retta attraversa un muro o una porta chiusa? */
export function blocked(sg: Wall[], x1: number, y1: number, x2: number, y2: number): boolean {
  for (const g of sg) if (segX([x1, y1], [x2, y2], [g[0], g[1]], [g[2], g[3]])) return true;
  return false;
}
