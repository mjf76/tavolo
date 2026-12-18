// Test automatici: `npm test`. I test sui pacchetti veri (DL0, DL1) si saltano se i file non ci sono.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { gridDist, snap, hexToW, wToHex, calibra, guessPpg, periodi } from "../src/core/grid.ts";
import { blocked, segs, visPoly } from "../src/core/geometry.ts";
import { parseUvtt } from "../src/core/uvtt.ts";
import { freeSpot, numera, placeParty, raggio, tp } from "../src/core/tokens.ts";
import { gridFromName } from "../src/core/gridDetect.ts";
import type { Campagna, Mappa } from "../src/core/types.ts";
import { buildZip, checkPack, readZip } from "../src/pack/zip.ts";
import { harnessCases } from "./harness.ts";

const GD = "D:/GDRIVE/H";
const DL0 = process.env.TAVOLO_DL0 || `${GD}/DND -Campagna Dragonlance/4_CAMPAGNA/DL0_Saltmarsh/TAVOLO_VTT/DL0_Saltmarsh.tavolo.zip`;
const DL1 = process.env.TAVOLO_DL1 || `${GD}/DND -Campagna Dragonlance/4_CAMPAGNA/DL1/TAVOLO_VTT/DL1_Sessione_01_v3.tavolo.zip`;
const CRIPTA = process.env.TAVOLO_CRIPTA || `${GD}/APP OWLBEAR RODEO/dati/mappe/test-cripta.dd2vtt`;

const sq = { gridType: "sq" as const, w: 20, h: 10 };
const hp = { gridType: "hexP" as const, w: 20, h: 10 };
const C0: Campagna = {
  v: 1, nome: "t", pg: [{ id: "a", nome: "Anna", colore: "#f00", raggio: 8 }, { id: "b", nome: "Bea" }],
  mappe: [], libreria: [{ id: "L1", nome: "Goblin", img: "x", taglia: 2 }],
};
const box: Pick<Mappa, "walls" | "doors" | "w" | "h"> = {
  w: 10, h: 10, walls: [[5, 0, 5, 4], [5, 6, 5, 10]], doors: [{ a: [5, 4], b: [5, 6], closed: true }],
};

type Case = [string, () => void | Promise<void>];
const cases: Case[] = [
  // ---- griglia ----
  ["griglia quadrata: snap al centro (1×1) e all'incrocio (2×2)", () => {
    assert.deepEqual(snap(sq, 3.2, 4.9, 1), [3.5, 4.5]);
    assert.deepEqual(snap(sq, 3.2, 4.9, 2), [3, 5]);
    assert.deepEqual(snap(sq, -5, 99, 1), [0.5, 9.5]);
  }],
  ["griglia quadrata: distanza = caselle (diagonale 1)", () => assert.equal(gridDist(sq, 0.5, 0.5, 3.5, 2.5), 3)],
  ["esagoni: andata e ritorno coordinate", () => {
    for (const [q, r] of [[0, 0], [3, 2], [5, -1]] as const) assert.deepEqual(wToHex(hp, ...hexToW(hp, q, r)), [q, r]);
  }],
  ["esagoni: distanza fra vicini = 1", () => {
    const a = hexToW(hp, 2, 2), b = hexToW(hp, 3, 2);
    assert.equal(gridDist(hp, a[0], a[1], b[0], b[1]), 1);
  }],
  ["calibrazione a 2 clic: 5 caselle in 500 px → 100 px, offset dal primo punto", () => {
    assert.deepEqual(calibra(sq, [130, 40], [630, 40], 5), { ppg: 100, offX: 30, offY: 40 });
    assert.equal(calibra(sq, [0, 0], [5, 0], 5), null);
  }],
  ["stima del passo senza griglia (3200×1800 → 100 px)", () => assert.equal(guessPpg(3200, 1800), 100)],
  ["periodi esagoni punta in alto", () => assert.deepEqual(periodi({ gridType: "hexP", ppg: 100 }).map(Math.round), [100, 173])],
  ["griglia dal nome del file _32x18", () => assert.equal(gridFromName("taverna_32x18.jpg", 3200, 1800)!.ppg, 100)],
  // ---- geometria ----
  ["muri: il muro blocca, la porta chiusa blocca, aperta no", () => {
    assert.equal(blocked(segs(box, [true]), 4.5, 2, 5.5, 2), true);
    assert.equal(blocked(segs(box, [true]), 4.5, 5, 5.5, 5), true);
    assert.equal(blocked(segs(box, [false]), 4.5, 5, 5.5, 5), false);
    assert.equal(blocked(segs(box, [false]), 1, 1, 3, 3), false);
  }],
  ["visibilità: da sinistra non si vede oltre il muro", () => {
    const poly = visPoly(2, 5, segs(box, [true]));
    assert.ok(poly.length > 4);
    assert.ok(Math.max(...poly.map((p) => p[0])) <= 5 + 1e-6);
  }],
  ["visibilità: con la porta aperta si vede la parete in fondo", () => {
    const poly = visPoly(2, 5, segs(box, [false]));
    assert.ok(Math.max(...poly.map((p) => p[0])) > 9.9);
  }],
  // ---- token ----
  ["token: aspetto da PG e da libreria", () => {
    assert.equal(tp(C0, { id: "1", kind: "pg", pg: "a", x: 0, y: 0 }).colore, "#f00");
    const g = tp(C0, { id: "2", kind: "npc", lib: "L1", x: 0, y: 0 });
    assert.equal(g.nome, "Goblin"); assert.equal(g.taglia, 2);
  }],
  ["token: numerazione dei doppioni e posto libero", () => {
    const toks = [{ id: "1", kind: "npc" as const, nome: "Goblin", x: 0.5, y: 0.5 }];
    assert.equal(numera(C0, toks, "Goblin"), "Goblin 2");
    assert.deepEqual(freeSpot(C0, sq, toks, 0.5, 0.5, 1).length, 2);
    assert.notDeepEqual(freeSpot(C0, sq, toks, 0.5, 0.5, 1), [0.5, 0.5]);
  }],
  ["token: Party qui mette solo i PG mancanti", () => {
    const toks = [{ id: "1", kind: "pg" as const, pg: "a", x: 5.5, y: 5.5 }];
    assert.equal(placeParty(C0, sq, toks, 5.5, 5.5), 1);
    assert.equal(placeParty(C0, sq, toks, 5.5, 5.5), 0);
  }],
  ["vista: override per mappa, poi quella del PG", () => {
    const t = { id: "1", kind: "pg" as const, pg: "a", x: 0, y: 0 };
    assert.equal(raggio(C0, { raggi: {} }, t), 8);
    assert.equal(raggio(C0, { raggi: { a: 12 } }, t), 12);
    assert.equal(raggio(C0, { raggi: { a: 0 } }, t), 0);
  }],
];

// ---- uvtt / dd2vtt reale ----
if (existsSync(CRIPTA)) cases.push(["dd2vtt test-cripta: muri, porte, dimensioni", () => {
  const u = parseUvtt(JSON.parse(readFileSync(CRIPTA, "utf8")));
  assert.ok(u.w > 0 && u.h > 0, "dimensioni");
  assert.ok(u.walls.length > 0, "muri");
  assert.ok(u.image && u.image.length > 1000, "immagine");
  console.log(`      ${u.w}×${u.h} caselle, ${u.walls.length} muri, ${u.doors.length} porte, ${u.luci.length} luci`);
}]);
else console.log("  (salto test-cripta: file non trovato)");

// ---- pacchetti reali ----
const sha = async (b?: Blob) => (b ? createHash("sha1").update(Buffer.from(await b.arrayBuffer())).digest("hex") : "");
for (const [nome, path] of [["DL0 Saltmarsh", DL0], ["DL1 Sessione 01 v3", DL1]] as const) {
  if (!existsSync(path)) { console.log(`  (salto ${nome}: pacchetto non trovato)`); continue; }
  cases.push([`pacchetto ${nome}: si apre, integro, andata e ritorno identica`, async () => {
    const buf = readFileSync(path);
    const p = await readZip(new Uint8Array(buf), nome);
    const prob = checkPack(p);
    assert.deepEqual(prob, [], prob.join("\n"));
    const nAsset = Object.values(p.A).reduce((n, a) => n + Object.keys(a).length, 0);
    console.log(`      ${p.C.pg.length} PG, ${p.C.mappe.length} mappe, ${(p.C.libreria || []).length} libreria, ${(p.C.atmosfere || []).length} atmosfere, ${nAsset} asset, ` +
      `${p.C.mappe.filter((m) => m.fog).length} con fog, ${p.C.mappe.filter((m) => m.anim).length} animate, ${p.C.mappe.filter((m) => (m.versioni || []).length).length} con versioni, ` +
      `griglie: ${[...new Set(p.C.mappe.map((m) => m.gridType || "sq"))].join("/")}`);
    const z = await buildZip(p.C, p.A);
    const q = await readZip(z, "copia");
    assert.deepEqual(q.C, p.C);
    assert.deepEqual(Object.keys(q.A).sort(), Object.keys(p.A).sort());
    for (const k of Object.keys(p.A))
      for (const kind of Object.keys(p.A[k]) as (keyof typeof p.A[string])[])
        assert.equal(await sha(q.A[k][kind]), await sha(p.A[k][kind]), `${k}/${kind}`);
  }]);
}

cases.push(...harnessCases(existsSync(DL0) ? DL0 : null));

let ok = 0, ko = 0;
for (const [name, fn] of cases) {
  try { await fn(); ok++; console.log("  ✔ " + name); }
  catch (e) { ko++; console.log("  ✘ " + name + "\n     " + String((e as Error).stack || e).split("\n").slice(0, 6).join("\n     ")); }
}
console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
