// Griglia: 'sq' quadrata, 'hexP' esagoni punta in alto, 'hexF' esagoni lato in alto.
// Unità di mappa = 1 casella (per gli esagoni: distanza tra lati opposti).
import type { GridType, Mappa } from "./types.ts";
import { md } from "./util.ts";

type GridMap = Pick<Mappa, "gridType"> & Partial<Pick<Mappa, "w" | "h" | "ppg">>;

export const R3 = Math.sqrt(3);
export const HS = 1 / R3;

export const gt = (m?: GridMap | null): GridType => (m && m.gridType) || "sq";
export const unita = (m: GridMap): string => (gt(m) === "sq" ? "caselle" : "esagoni");

export function hexO(m: GridMap): [number, number] {
  return gt(m) === "hexP" ? [0.5, HS] : [HS, 0.5];
}
export function hexToW(m: GridMap, q: number, r: number): [number, number] {
  const [ox, oy] = hexO(m);
  return gt(m) === "hexP"
    ? [ox + HS * R3 * (q + r / 2), oy + HS * 1.5 * r]
    : [ox + HS * 1.5 * q, oy + HS * R3 * (r + q / 2)];
}
export function hexRound(q: number, r: number): [number, number] {
  const x = q, z = r, y = -x - z;
  let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
  const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return [rx, rz];
}
export function wToHex(m: GridMap, x: number, y: number): [number, number] {
  const [ox, oy] = hexO(m);
  x -= ox;
  y -= oy;
  return gt(m) === "hexP"
    ? hexRound((R3 / 3 * x - y / 3) / HS, (2 / 3 * y) / HS)
    : hexRound((2 / 3 * x) / HS, (-x / 3 + R3 / 3 * y) / HS);
}
export function hexDist(a: [number, number], b: [number, number]): number {
  return (Math.abs(a[0] - b[0]) + Math.abs(a[0] + a[1] - b[0] - b[1]) + Math.abs(a[1] - b[1])) / 2;
}
/** distanza in caselle: quadrata = Chebyshev (come il VTT originale), esagoni = distanza esagonale */
export function gridDist(m: GridMap, x1: number, y1: number, x2: number, y2: number): number {
  if (gt(m) === "sq") return Math.round(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)));
  return hexDist(wToHex(m, x1, y1), wToHex(m, x2, y2));
}
/** aggancia al centro della casella (taglia dispari) o all'incrocio (taglia pari), dentro la mappa */
export function snap(m: GridMap & { w: number; h: number }, x: number, y: number, sz: number): [number, number] {
  if (gt(m) !== "sq") {
    x = Math.min(Math.max(x, 0.3), m.w - 0.3);
    y = Math.min(Math.max(y, 0.3), m.h - 0.3);
    return hexToW(m, ...wToHex(m, x, y));
  }
  const nx = sz % 2 ? Math.floor(x) + 0.5 : Math.round(x);
  const ny = sz % 2 ? Math.floor(y) + 0.5 : Math.round(y);
  return [Math.min(Math.max(nx, sz / 2), m.w - sz / 2), Math.min(Math.max(ny, sz / 2), m.h - sz / 2)];
}
/** periodo della griglia in pixel lungo x e y */
export function periodi(m: GridMap & { ppg: number }): [number, number] {
  const g = gt(m), k = m.ppg;
  return g === "sq" ? [k, k] : g === "hexP" ? [k, R3 * k] : [R3 * k, k];
}
/** senza griglia disegnata: la misura che dà un numero di caselle "da battlemap" (20-45 in larghezza) */
export function guessPpg(W: number, H: number): number {
  const pref = [100, 120, 140, 70, 72, 128, 150, 200, 256, 300, 50, 60, 64, 75, 80, 90, 96, 110, 112, 160, 180, 240];
  let best: number | null = null, bs = -1;
  for (let c = 30; c <= 320; c++) {
    if (W % c || H % c) continue;
    const n = W / c;
    const sc = (n >= 20 && n <= 45 ? 100 : n >= 10 && n <= 80 ? 40 : 0) + (pref.includes(c) ? 20 : 0) - Math.abs(n - 32) / 4;
    if (sc > bs) { bs = sc; best = c; }
  }
  return best || 100;
}
/** calibrazione a 2 clic: punti in pixel dell'immagine, n caselle di distanza */
export function calibra(m: GridMap, p1: [number, number], p2: [number, number], n: number): { ppg: number; offX: number; offY: number } | null {
  const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  if (d < 10) return null;
  const k = d / n, g = gt(m);
  let ox: number, oy: number;
  if (g === "sq") { ox = md(p1[0], k); oy = md(p1[1], k); }
  else if (g === "hexP") { ox = md(p1[0] - 0.5 * k, k); oy = md(p1[1] - HS * k, R3 * k); }
  else { ox = md(p1[0] - HS * k, R3 * k); oy = md(p1[1] - 0.5 * k, k); }
  return { ppg: +k.toFixed(4), offX: +ox.toFixed(2), offY: +oy.toFixed(2) };
}
/** ricalcola w e h in caselle da pixel, passo e spostamento della griglia */
export function applyGridSize(m: Mappa): void {
  m.offX = +(m.offX || 0);
  m.offY = +(m.offY || 0);
  m.w = +(((m.pxW || 0) - m.offX) / (m.ppg || 1)).toFixed(4);
  m.h = +(((m.pxH || 0) - m.offY) / (m.ppg || 1)).toFixed(4);
  (m.tokens || []).forEach((t) => {
    t.x = Math.min(t.x, m.w - 0.5);
    t.y = Math.min(t.y, m.h - 0.5);
  });
}

/** vertici di un esagono di centro (cx, cy) */
export function hexPathPts(m: GridMap, cx: number, cy: number, rad: number): [number, number][] {
  const a0 = gt(m) === "hexP" ? Math.PI / 6 : 0;
  const out: [number, number][] = [];
  for (let i = 0; i < 6; i++) { const a = a0 + i * Math.PI / 3; out.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]); }
  return out;
}
/** centri degli esagoni che coprono la mappa */
export function hexCentersOf(m: GridMap & { w: number; h: number }): [number, number][] {
  const W = m.w, H = m.h;
  const a = wToHex(m, 0, 0), b = wToHex(m, W, H), c = wToHex(m, W, 0), d = wToHex(m, 0, H);
  const qs = [a[0], b[0], c[0], d[0]], rs = [a[1], b[1], c[1], d[1]];
  const out: [number, number][] = [];
  for (let q = Math.min(...qs) - 2; q <= Math.max(...qs) + 2; q++)
    for (let r = Math.min(...rs) - 2; r <= Math.max(...rs) + 2; r++) {
      const [cx, cy] = hexToW(m, q, r);
      if (cx < -1 || cy < -1 || cx > W + 1 || cy > H + 1) continue;
      out.push([cx, cy]);
    }
  return out;
}
