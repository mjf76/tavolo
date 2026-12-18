// Protocollo di rete v1 (identico al Tavolo VTT a file unico).
// DM = host; tavolo e giocatori = client.
import type { ClientRole, Door, Luce, Mappa, PG, LibItem, Token, GridType, MapRoles, Wall } from "../core/types.ts";

/** metadati di una mappa inviati ai client (niente token, niente asset) */
export interface MapMeta {
  id: string; nome: string; w: number; h: number; gridType: GridType;
  ppg?: number; offX?: number; offY?: number; pxW?: number; pxH?: number;
  grid?: boolean; walls: Wall[]; doors: Door[]; fog: boolean;
  raggi?: Record<string, number>; ruoli: MapRoles; rev: number; luci: Luce[]; buio: boolean;
}

// client → DM
export type ToHost =
  | { t: "hello"; role: ClientRole }
  | { t: "move"; map: string; id: string; x: number; y: number };

// DM → client
export type ToClient =
  | { t: "camp"; nome: string; pg: PG[]; libreria: LibItem[] }
  | { t: "idle" }
  | { t: "map"; m: MapMeta }
  | { t: "ver"; map: string; video: boolean }
  | { t: "asset"; map: string; k: "img" | "video" | "audio"; mime: string; buf: ArrayBuffer }
  | { t: "vol"; on: boolean }
  | { t: "atmoA"; id: string; mime: string; buf: ArrayBuffer }
  | { t: "atmo"; id: string | null }
  | { t: "gridv"; on: boolean | null }
  | { t: "sfx"; k: string }
  | { t: "state"; map: string; tokens: Token[]; doors: boolean[]; luci: boolean[]; buio: boolean; exp: string | null }
  | { t: "show"; map: string }
  | { t: "move"; map: string; id: string; x: number; y: number }
  | { t: "tokens"; map: string; tokens: Token[] }
  | { t: "doors"; map: string; doors: boolean[] }
  | { t: "luci"; map: string; luci: boolean[] }
  | { t: "buio"; map: string; on: boolean }
  | { t: "resetfog"; map: string };

export function metaOf(m: Mappa): MapMeta {
  return {
    id: m.id, nome: m.nome, w: m.w, h: m.h, gridType: m.gridType || "sq", ppg: m.ppg, offX: m.offX, offY: m.offY,
    pxW: m.pxW, pxH: m.pxH, grid: m.grid, walls: m.walls, doors: m.doors, fog: m.fog, raggi: m.raggi,
    ruoli: m.ruoli, rev: m.rev, luci: m.luci || [], buio: !!m.buio,
  };
}

/** metadati ricevuti → mappa lato client */
export function mapFromMeta(d: MapMeta): Mappa {
  return { ...d, tokens: [], mime: {} } as Mappa;
}

export const isObj = (x: unknown): x is { t: string } & Record<string, unknown> =>
  !!x && typeof x === "object" && typeof (x as { t?: unknown }).t === "string";
