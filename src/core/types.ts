// Formato del pacchetto .tavolo.zip, versione 1 (identico al Tavolo VTT a file unico).
// I campi sono quelli scritti dal VTT originale e da tools/crea_pacchetto.py: non rinominarli.

export type GridType = "sq" | "hexP" | "hexF";
export type Role = "prep" | "dm" | "tavolo" | "pg";
export type ClientRole = "tavolo" | "pg";

export interface PG {
  id: string;
  nome: string;
  giocatore?: string;
  colore?: string;
  /** vista in caselle; 0 = illimitata */
  raggio?: number;
  /** data URL del token */
  img?: string | null;
}

export interface LibItem {
  id: string;
  nome: string;
  img?: string;
  taglia?: number;
}

export interface Atmosfera {
  id: string;
  nome: string;
  mime?: string;
}

export interface Door {
  a: [number, number];
  b: [number, number];
  closed: boolean;
  secret?: boolean;
}

export interface Luce {
  x: number;
  y: number;
  r: number;
  on?: boolean;
}

/** segmento di muro: [x1, y1, x2, y2] in caselle */
export type Wall = [number, number, number, number];

export type Mark = "r" | "g" | "y";

export interface Token {
  id: string;
  kind: "pg" | "npc";
  /** id del PG (kind = pg) */
  pg?: string;
  /** id della voce di libreria */
  lib?: string;
  nome?: string;
  colore?: string;
  taglia?: number;
  img?: string | null;
  hidden?: boolean;
  torcia?: boolean;
  marks?: Mark[];
  x: number;
  y: number;
}

export interface MapVersion {
  id: string;
  nome: string;
  mime?: Record<string, string>;
}

export interface MapRoles {
  tavolo: boolean;
  pg: boolean;
}

export interface Mappa {
  id: string;
  nome: string;
  ruoli: MapRoles;
  /** larghezza e altezza in caselle */
  w: number;
  h: number;
  walls: Wall[];
  doors: Door[];
  luci?: Luce[];
  fog: boolean;
  buio?: boolean;
  anim?: boolean;
  /** vista per PG su questa mappa: id PG → caselle */
  raggi?: Record<string, number>;
  tokens: Token[];
  mime: Record<string, string>;
  rev: number;
  grid?: boolean;
  gridType?: GridType;
  src?: string;
  uvtt?: boolean;
  pxW?: number;
  pxH?: number;
  ppg?: number;
  offX?: number;
  offY?: number;
  lightAuto?: boolean;
  /** nome della versione base */
  verNome?: string;
  versioni?: MapVersion[];
  /** versione attiva (solo in sessione) */
  ver?: string;
}

export interface Campagna {
  v: 1;
  nome: string;
  pg: PG[];
  mappe: Mappa[];
  libreria?: LibItem[];
  atmosfere?: Atmosfera[];
}

export type AssetKind = "full" | "light" | "video" | "audio";
export const ASSET_KINDS: AssetKind[] = ["full", "light", "video", "audio"];
export type AssetSet = Partial<Record<AssetKind, Blob>>;
/** asset locali: chiave = id mappa, id+'~'+idVersione, 'atmo:'+idAtmosfera */
export type AssetStore = Record<string, AssetSet>;

export function emptyCampagna(): Campagna {
  return { v: 1, nome: "", pg: [], mappe: [], libreria: [] };
}
