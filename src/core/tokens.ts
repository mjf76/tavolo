// Aspetto e collocazione dei token (logica pura).
import { snap } from "./grid.ts";
import type { Campagna, Mappa, Token } from "./types.ts";
import { uid } from "./util.ts";

export interface TokProps { nome: string; colore: string; img?: string | null; taglia: number }

/** nome, colore, immagine e taglia effettivi (dal PG o dalla libreria) */
export function tp(C: Pick<Campagna, "pg" | "libreria">, t: Token): TokProps {
  if (t.kind === "pg") {
    const p = C.pg.find((x) => x.id === t.pg);
    return { nome: (p && p.nome) || "?", colore: (p && p.colore) || "#3a7bd5", img: p && p.img, taglia: 1 };
  }
  const L = t.lib ? (C.libreria || []).find((x) => x.id === t.lib) : undefined;
  return {
    nome: t.nome || (L && L.nome) || "?",
    colore: t.colore || "#b03030",
    img: t.img || (L && L.img),
    taglia: +(t.taglia as number) || (L && +(L.taglia as number)) || 1,
  };
}

type MapGeo = Pick<Mappa, "w" | "h" | "gridType">;

/** primo posto libero vicino a (x, y), a spirale */
export function freeSpot(C: Pick<Campagna, "pg" | "libreria">, m: MapGeo, tokens: Token[], x: number, y: number, sz: number): [number, number] {
  const occ = (px: number, py: number) =>
    tokens.some((t) => Math.abs(t.x - px) < (tp(C, t).taglia + sz) / 2 - 0.01 && Math.abs(t.y - py) < (tp(C, t).taglia + sz) / 2 - 0.01);
  const [bx, by] = snap(m, x, y, sz);
  if (!occ(bx, by)) return [bx, by];
  for (let r = 1; r < 12; r++)
    for (let dx = -r; dx <= r; dx++)
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const [px, py] = snap(m, bx + dx * sz, by + dy * sz, sz);
        if (!occ(px, py)) return [px, py];
      }
  return [bx, by];
}

/** "Goblin" → "Goblin 2" se in mappa c'è già un Goblin */
export function numera(C: Pick<Campagna, "pg" | "libreria">, tokens: Token[], nome: string): string {
  const n = tokens.filter((t) => t.kind !== "pg" && String(tp(C, t).nome).replace(/ \d+$/, "") === nome).length;
  return n ? nome + " " + (n + 1) : nome;
}

/** mette sulla mappa i PG che mancano, attorno a (cx, cy); restituisce quanti ne ha aggiunti */
export function placeParty(C: Campagna, m: MapGeo, tokens: Token[], cx: number, cy: number): number {
  const have = new Set(tokens.filter((t) => t.kind === "pg").map((t) => t.pg));
  let i = 0, added = 0;
  C.pg.forEach((p) => {
    if (have.has(p.id)) return;
    const [x, y] = freeSpot(C, m, tokens, cx + (i % 3) - 1, cy + Math.floor(i / 3), 1);
    i++;
    tokens.push({ id: uid(), kind: "pg", pg: p.id, x, y });
    added++;
  });
  return added;
}

/** raggio di vista del token PG su questa mappa (0 = illimitato) */
export function raggio(C: Pick<Campagna, "pg">, m: Pick<Mappa, "raggi">, t: Token): number {
  const o = m.raggi && t.pg ? (m.raggi as Record<string, number | string | null>)[t.pg] : undefined;
  if (o !== undefined && o !== null && o !== "") return +o;
  const p = C.pg.find((x) => x.id === t.pg);
  return p ? +(p.raggio as number) || 0 : 0;
}
