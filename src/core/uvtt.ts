// Import .uvtt / .dd2vtt (Universal VTT): muri, porte, luci e immagine.
import type { Door, Luce, Wall } from "./types.ts";

interface P { x: number; y: number }
export interface UvttJson {
  resolution?: { map_origin?: P; map_size: P; pixels_per_grid?: number };
  line_of_sight?: P[][];
  objects_line_of_sight?: P[][];
  portals?: { bounds: P[]; closed?: boolean; secret?: boolean }[];
  lights?: { position: P; range?: number; on?: boolean }[];
  image?: string;
}
export interface Uvtt {
  w: number;
  h: number;
  ppg: number;
  walls: Wall[];
  doors: Door[];
  luci: Luce[];
  /** immagine in base64 senza intestazione */
  image: string | null;
}

export function parseUvtt(j: UvttJson): Uvtt {
  if (!j || !j.resolution) throw new Error("Non è un file uvtt");
  const o = j.resolution.map_origin || { x: 0, y: 0 };
  const walls: Wall[] = [];
  for (const k of ["line_of_sight", "objects_line_of_sight"] as const)
    for (const pl of j[k] || [])
      for (let i = 0; i < pl.length - 1; i++)
        walls.push([
          +(pl[i].x - o.x).toFixed(4), +(pl[i].y - o.y).toFixed(4),
          +(pl[i + 1].x - o.x).toFixed(4), +(pl[i + 1].y - o.y).toFixed(4),
        ]);
  const doors: Door[] = (j.portals || []).map((p) => ({
    a: [p.bounds[0].x - o.x, p.bounds[0].y - o.y],
    b: [p.bounds[1].x - o.x, p.bounds[1].y - o.y],
    closed: p.closed !== false,
    secret: !!p.secret,
  }));
  const luci: Luce[] = (j.lights || []).map((l) => ({
    x: +(l.position.x - o.x).toFixed(3),
    y: +(l.position.y - o.y).toFixed(3),
    r: +(l.range as number) || 4,
    on: l.on !== false,
  }));
  return {
    w: j.resolution.map_size.x,
    h: j.resolution.map_size.y,
    ppg: +(j.resolution.pixels_per_grid as number) || 100,
    walls, doors, luci,
    image: j.image || null,
  };
}

/** tipo MIME dall'intestazione base64 */
export function b64Mime(b64: string): string {
  const h = b64.slice(0, 8);
  return h.startsWith("/9j/") ? "image/jpeg" : h.startsWith("UklGR") ? "image/webp" : "image/png";
}
export function b64Blob(b64: string): Blob {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: b64Mime(b64) });
}
