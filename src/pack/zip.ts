// Pacchetto .tavolo.zip, formato v1:
//   campagna.json
//   mappe/<id>/{full,light,video,audio}
//   mappe/<id>/v/<idVersione>/{full,light,video,audio}
//   atmosfere/<id>
// Il campagna.json può stare anche in una sottocartella (zip ricompresso a mano).
import JSZip from "jszip";
import { ASSET_KINDS, type AssetStore, type Campagna } from "../core/types.ts";
import { clone, mb } from "../core/util.ts";

export interface Pack { C: Campagna; A: AssetStore }

type ZipInput = Blob | ArrayBuffer | Uint8Array;

const sizeOf = (f: ZipInput): string =>
  f instanceof Blob ? mb(f) : (f.byteLength / 1048576).toFixed(1) + " MB";

export async function readZip(file: ZipInput, name = "pacchetto"): Promise<Pack> {
  let z: JSZip;
  try {
    z = await JSZip.loadAsync(file instanceof Blob ? await file.arrayBuffer() : file);
  } catch {
    throw new Error(`"${name}" (${sizeOf(file)}) non è uno zip leggibile: forse non è ancora scaricato del tutto da Drive`);
  }
  let pre = "";
  let cj = z.file("campagna.json");
  if (!cj) {
    const f = z.file(/(^|\/)campagna\.json$/)[0];
    if (f) { pre = f.name.replace(/campagna\.json$/, ""); cj = f; }
  }
  if (!cj) {
    const nomi = Object.keys(z.files).slice(0, 4).join(", ");
    throw new Error(`"${name}" (${sizeOf(file)}) non è un pacchetto Tavolo. Contiene: ${nomi || "niente"}`);
  }
  const C = JSON.parse(await cj.async("string")) as Campagna;
  if (!C || !Array.isArray(C.mappe) || !Array.isArray(C.pg)) throw new Error(`"${name}": campagna.json non valido`);
  const A: AssetStore = {};
  const blob = async (path: string, type: string): Promise<Blob | undefined> => {
    const f = z.file(pre + path);
    return f ? new Blob([await f.async("arraybuffer")], { type }) : undefined;
  };
  for (const m of C.mappe) {
    A[m.id] = {};
    for (const k of ASSET_KINDS) {
      const b = await blob(`mappe/${m.id}/${k}`, (m.mime && m.mime[k]) || "");
      if (b) A[m.id][k] = b;
    }
    for (const v of m.versioni || []) {
      const key = m.id + "~" + v.id;
      A[key] = {};
      for (const k of ASSET_KINDS) {
        const b = await blob(`mappe/${m.id}/v/${v.id}/${k}`, (v.mime && v.mime[k]) || "");
        if (b) A[key][k] = b;
      }
    }
  }
  for (const a of C.atmosfere || []) {
    const b = await blob(`atmosfere/${a.id}`, a.mime || "audio/mpeg");
    if (b) A["atmo:" + a.id] = { audio: b };
  }
  return { C, A };
}

export async function buildZip(C: Campagna, A: AssetStore): Promise<Blob> {
  const z = new JSZip();
  const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  const out = clone(C);
  out.mappe.forEach((m) => { delete (m as { ratio?: unknown }).ratio; delete m.ver; });
  z.file("campagna.json", JSON.stringify(out));
  for (const m of C.mappe) {
    const a = A[m.id] || {};
    for (const k of ASSET_KINDS) if (a[k]) z.file(`mappe/${m.id}/${k}`, await bytes(a[k] as Blob));
    for (const v of m.versioni || []) {
      const b = A[m.id + "~" + v.id] || {};
      for (const k of ASSET_KINDS) if (b[k]) z.file(`mappe/${m.id}/v/${v.id}/${k}`, await bytes(b[k] as Blob));
    }
  }
  for (const a of C.atmosfere || []) {
    const b = A["atmo:" + a.id] && A["atmo:" + a.id].audio;
    if (b) z.file(`atmosfere/${a.id}`, await bytes(b));
  }
  const u = await z.generateAsync({ type: "uint8array", compression: "STORE" });
  return new Blob([u as Uint8Array<ArrayBuffer>], { type: "application/zip" });
}

export const packFileName = (C: Campagna): string =>
  ((C.nome || "campagna").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "campagna") + ".tavolo.zip";

/** controllo di integrità: cosa manca o non torna nel pacchetto */
export function checkPack(p: Pack): string[] {
  const out: string[] = [];
  const pgIds = new Set(p.C.pg.map((x) => x.id));
  const libIds = new Set((p.C.libreria || []).map((x) => x.id));
  for (const m of p.C.mappe) {
    const a = p.A[m.id] || {};
    if (!a.full && !a.light) out.push(`mappa "${m.nome}": manca l'immagine`);
    if (m.anim && !a.video) out.push(`mappa "${m.nome}": animata ma senza video`);
    if (!(m.w > 0 && m.h > 0)) out.push(`mappa "${m.nome}": dimensioni non valide`);
    for (const t of m.tokens || []) {
      if (t.kind === "pg" && !pgIds.has(t.pg as string)) out.push(`mappa "${m.nome}": token di un PG inesistente`);
      if (t.lib && !libIds.has(t.lib)) out.push(`mappa "${m.nome}": token "${t.nome}" con voce di libreria inesistente`);
    }
    for (const v of m.versioni || []) {
      const b = p.A[m.id + "~" + v.id] || {};
      if (!b.full && !b.light) out.push(`mappa "${m.nome}", versione "${v.nome}": manca l'immagine`);
    }
  }
  for (const a of p.C.atmosfere || []) if (!p.A["atmo:" + a.id]) out.push(`atmosfera "${a.nome}": manca il file`);
  return out;
}
