// Harness multi-client in memoria: 1 DM + 1 tavolo + 2 giocatori, protocollo vero, rete simulata.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Campagna, Mappa } from "../src/core/types.ts";
import { MemoryClient, MemoryHost, flush } from "../src/net/memory.ts";
import { readZip } from "../src/pack/zip.ts";
import { Client, type MediaPort } from "../src/session/client.ts";
import { Host, memoryKV } from "../src/session/host.ts";
import { World } from "../src/session/world.ts";

const fakeMedia = (): MediaPort & { videos: number; audios: number } => {
  const fake = () => ({ paused: true, loop: false, muted: false, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; }, addEventListener() {} });
  const m = {
    videos: 0, audios: 0,
    image: async (b: Blob) => ({ size: b.size }) as unknown as CanvasImageSource,
    video: () => { m.videos++; return fake() as unknown as HTMLVideoElement; },
    audio: () => { m.audios++; return fake() as unknown as HTMLAudioElement; },
  };
  return m;
};
const quietUI = () => {
  const log: string[] = [];
  return { log, toast: (m: string) => void log.push(m), overlay: () => {} };
};

let codeN = 1000;
async function table(C: Campagna, A: World["A"]) {
  const code = String(++codeN);
  const dmW = new World(); dmW.role = "dm"; dmW.C = C; dmW.A = A;
  const dmUI = quietUI();
  const host = new Host(dmW, new MemoryHost(), dmUI, memoryKV());
  host.start(code);
  const mk = (role: "tavolo" | "pg") => {
    const w = new World(); w.role = role;
    const media = fakeMedia();
    const ui = quietUI();
    const c = new Client(w, role, new MemoryClient(), media, ui);
    const recv: { t: string }[] = [];
    (c.net as MemoryClient).onData((d) => void recv.push(d as { t: string }));
    c.start(code);
    return { w, c, media, ui, recv };
  };
  const tv = mk("tavolo"), p1 = mk("pg"), p2 = mk("pg");
  await flush();
  return { dmW, host, dmUI, tv, p1, p2 };
}

const blob = (n: number, type = "image/jpeg") => new Blob([new Uint8Array(n).fill(7)], { type });

function synth(): { C: Campagna; A: World["A"] } {
  const base = (id: string, nome: string, extra: Partial<Mappa> = {}): Mappa => ({
    id, nome, ruoli: { tavolo: true, pg: true }, w: 10, h: 10,
    walls: [[5, 0, 5, 4], [5, 6, 5, 10]], doors: [{ a: [5, 4], b: [5, 6], closed: true }],
    fog: true, raggi: {}, mime: { full: "image/jpeg", light: "image/jpeg" }, rev: 1,
    tokens: [
      { id: "tA", kind: "pg", pg: "a", x: 2.5, y: 5.5 },
      { id: "tB", kind: "pg", pg: "b", x: 2.5, y: 2.5 },
      { id: "g1", kind: "npc", nome: "Goblin", hidden: true, x: 8.5, y: 5.5 },
    ],
    ...extra,
  });
  const C: Campagna = {
    v: 1, nome: "Prova", pg: [{ id: "a", nome: "Anna", colore: "#f00" }, { id: "b", nome: "Bea", colore: "#0f0" }],
    mappe: [
      base("m1", "Cripta", { anim: true, mime: { full: "image/jpeg", light: "image/jpeg", video: "video/mp4", audio: "audio/mpeg" }, versioni: [{ id: "n", nome: "Notte" }], verNome: "Giorno" }),
      base("m2", "Segreta del DM", { ruoli: { tavolo: false, pg: false } }),
      base("m3", "Solo TV", { ruoli: { tavolo: true, pg: false } }),
    ],
    libreria: [{ id: "L1", nome: "Orco", img: "data:x", taglia: 1 }],
    atmosfere: [{ id: "at1", nome: "Taverna", mime: "audio/mpeg" }],
  };
  const A: World["A"] = {
    m1: { full: blob(3000), light: blob(1000), video: blob(5000, "video/mp4"), audio: blob(700, "audio/mpeg") },
    "m1~n": { full: blob(3100), light: blob(1100) },
    m2: { full: blob(2000), light: blob(900) },
    m3: { full: blob(2500), light: blob(800) },
    "atmo:at1": { audio: blob(600, "audio/mpeg") },
  };
  return { C, A };
}

type Case = [string, () => Promise<void>];
export function harnessCases(dl0: string | null): Case[] {
  const cases: Case[] = [
    ["harness: senza mappa attiva i client ricevono campagna e 'idle'", async () => {
      const { C, A } = synth();
      const T = await table(C, A);
      assert.equal(T.host.count("tavolo"), 1);
      assert.equal(T.host.count("pg"), 2);
      for (const x of [T.tv, T.p1, T.p2]) {
        assert.deepEqual(x.recv.map((m) => m.t), ["camp", "idle"]);
        assert.equal(x.w.C.pg.length, 2);
      }
    }],
    ["harness: mappa attivata → TV riceve immagine full + video + audio, telefoni solo la light", async () => {
      const { C, A } = synth();
      const T = await table(C, A);
      T.host.activate("m1");
      await flush();
      const img = (x: typeof T.tv) => x.recv.find((m) => m.t === "asset" && (m as { k?: string }).k === "img") as { buf: ArrayBuffer } | undefined;
      assert.equal(img(T.tv)!.buf.byteLength, 3000);
      assert.equal(img(T.p1)!.buf.byteLength, 1000);
      assert.equal(T.tv.media.videos, 1);
      assert.equal(T.tv.media.audios, 1);
      assert.equal(T.p1.media.videos + T.p1.media.audios, 0);
      for (const x of [T.tv, T.p1, T.p2]) {
        assert.equal(x.w.cur, "m1");
        assert.equal(x.w.curMS!.tokens.length, 3);
        assert.deepEqual(x.w.curMS!.doors, [true]);
      }
      const seq = T.tv.recv.map((m) => m.t).join(",");
      assert.equal(seq, "camp,idle,map,ver,asset,asset,asset,vol,atmo,gridv,state,show");
    }],
    ["harness: mossa valida del giocatore arriva a tutti; attraverso il muro viene respinta", async () => {
      const { C, A } = synth();
      const T = await table(C, A);
      T.host.activate("m1"); await flush();
      T.p1.c.send({ t: "move", map: "m1", id: "tA", x: 3.5, y: 5.5 }); await flush();
      for (const w of [T.dmW, T.tv.w, T.p1.w, T.p2.w]) assert.equal(w.ms("m1")!.tokens.find((t) => t.id === "tA")!.x, 3.5);
      // attraverso la porta chiusa
      T.p1.w.ms("m1")!.tokens.find((t) => t.id === "tA")!.x = 6.5; // il telefono lo sposta in locale
      const before = T.p2.recv.length;
      T.p1.c.send({ t: "move", map: "m1", id: "tA", x: 6.5, y: 5.5 }); await flush();
      assert.equal(T.dmW.ms("m1")!.tokens.find((t) => t.id === "tA")!.x, 3.5, "il DM non accetta");
      assert.equal(T.p1.w.ms("m1")!.tokens.find((t) => t.id === "tA")!.x, 3.5, "il telefono viene rimesso a posto");
      assert.equal(T.p2.recv.length, before, "gli altri non ricevono nulla");
      // un giocatore non può muovere un mostro
      T.p1.c.send({ t: "move", map: "m1", id: "g1", x: 7.5, y: 5.5 }); await flush();
      assert.equal(T.dmW.ms("m1")!.tokens.find((t) => t.id === "g1")!.x, 8.5);
    }],
    ["harness: porta aperta dal DM → passa; luci, buio, segni e rivela arrivano a tutti", async () => {
      const { C, A } = synth();
      const T = await table(C, A);
      T.host.activate("m1"); await flush();
      T.host.door("m1", 0); await flush();
      for (const x of [T.tv, T.p1, T.p2]) assert.deepEqual(x.w.ms("m1")!.doors, [false]);
      T.p1.c.send({ t: "move", map: "m1", id: "tA", x: 6.5, y: 5.5 }); await flush();
      assert.equal(T.tv.w.ms("m1")!.tokens.find((t) => t.id === "tA")!.x, 6.5);
      T.host.buio("m1", true); await flush();
      assert.equal(T.p2.w.ms("m1")!.m.buio, true);
      T.host.tokEdit("m1", "g1", { marks: ["r"] }); await flush();
      assert.deepEqual(T.tv.w.ms("m1")!.tokens.find((t) => t.id === "g1")!.marks, ["r"]);
      assert.equal(T.tv.w.ms("m1")!.tokens.find((t) => t.id === "g1")!.hidden, true);
      T.host.rivelaTutti("m1"); await flush();
      assert.equal(T.tv.w.ms("m1")!.tokens.find((t) => t.id === "g1")!.hidden, false);
    }],
    ["harness: mappa solo DM non cambia TV e telefoni; mappa solo TV cambia solo la TV", async () => {
      const { C, A } = synth();
      const T = await table(C, A);
      T.host.activate("m1"); await flush();
      T.host.activate("m2"); await flush();
      assert.equal(T.dmW.cur, "m2");
      for (const x of [T.tv, T.p1]) assert.equal(x.w.cur, "m1");
      T.host.activate("m3"); await flush();
      assert.equal(T.tv.w.cur, "m3");
      assert.equal(T.p1.w.cur, "m1");
    }],
    ["harness: cambio versione (giorno/notte) rimanda l'immagine nuova, token e porte restano", async () => {
      const { C, A } = synth();
      const T = await table(C, A);
      T.host.activate("m1"); await flush();
      T.host.door("m1", 0); await flush();
      const n0 = T.p1.recv.length;
      T.host.setVer("m1", "n"); await flush();
      const imgs = T.p1.recv.slice(n0).filter((m) => m.t === "asset") as unknown as { buf: ArrayBuffer }[];
      assert.equal(imgs[0].buf.byteLength, 1100);
      assert.deepEqual(T.p1.w.ms("m1")!.doors, [false]);
      // la versione notte non ha audio: resta quello della base
      const tvAssets = T.tv.recv.filter((m) => m.t === "asset").map((m) => (m as unknown as { k: string; buf: ArrayBuffer }).k + (m as unknown as { buf: ArrayBuffer }).buf.byteLength);
      assert.ok(tvAssets.includes("img3100") && tvAssets.includes("audio700"), tvAssets.join(" "));
    }],
    ["harness: atmosfera mandata una sola volta e solo alla TV; effetti solo alla TV", async () => {
      const { C, A } = synth();
      const T = await table(C, A);
      T.host.activate("m1"); await flush();
      T.host.setAtmo("at1", "Taverna"); await flush();
      T.host.setAtmo(null, "Audio della mappa"); await flush();
      T.host.setAtmo("at1", "Taverna"); await flush();
      assert.equal(T.tv.recv.filter((m) => m.t === "atmoA").length, 1);
      assert.equal(T.tv.c.atmoSel, "at1");
      assert.equal(T.p1.recv.filter((m) => m.t.startsWith("atmo")).length, 0);
      T.host.sfx("tuono", "Tuono"); await flush();
      assert.equal(T.tv.recv.filter((m) => m.t === "sfx").length, 1);
      assert.equal(T.p1.recv.filter((m) => m.t === "sfx").length, 0);
    }],
    ["harness: griglia per schermo e giocatore che arriva tardi riceve lo stato attuale", async () => {
      const { C, A } = synth();
      const T = await table(C, A);
      T.host.activate("m1"); await flush();
      T.host.setGrid("pg", false); await flush();
      assert.equal(T.p1.c.gridOv, false);
      assert.equal(T.tv.c.gridOv, null);
      T.host.tokEdit("m1", "tB", { torcia: true });
      T.host.door("m1", 0); await flush();
      const late = new Client(Object.assign(new World(), { role: "pg" }), "pg", new MemoryClient(), fakeMedia(), quietUI());
      late.start(T.host.code); await flush();
      assert.equal(late.w.cur, "m1");
      assert.equal(late.gridOv, false);
      assert.deepEqual(late.w.ms("m1")!.doors, [false]);
      assert.equal(late.w.ms("m1")!.tokens.find((t) => t.id === "tB")!.torcia, true);
    }],
  ];
  if (dl0) cases.push(["harness DL0 Saltmarsh: il DM apre tutte le mappe, TV e telefoni le ricevono tutte", async () => {
    const p = await readZip(new Uint8Array(readFileSync(dl0)), "DL0");
    const T = await table(p.C, p.A);
    const tvIds: string[] = [], pgIds: string[] = [];
    for (const m of p.C.mappe) {
      T.host.activate(m.id); await flush(40);
      assert.equal(T.dmW.cur, m.id);
      if (m.ruoli.tavolo) { assert.equal(T.tv.w.cur, m.id, `TV su ${m.nome}`); tvIds.push(m.id); }
      if (m.ruoli.pg) { assert.equal(T.p1.w.cur, m.id, `telefono su ${m.nome}`); pgIds.push(m.id); }
      const st = T.tv.w.ms(T.tv.w.cur);
      if (st && st.id === m.id) assert.equal(st.tokens.length, T.dmW.ms(m.id)!.tokens.length);
    }
    const mb = (x: typeof T.tv) => (x.recv.filter((m) => m.t === "asset").reduce((n, m) => n + (m as unknown as { buf: ArrayBuffer }).buf.byteLength, 0) / 1048576).toFixed(1);
    console.log(`      mappe ${p.C.mappe.length}: ${tvIds.length} alla TV (${mb(T.tv)} MB), ${pgIds.length} ai telefoni (${mb(T.p1)} MB ciascuno); video ${T.tv.media.videos}, audio ${T.tv.media.audios}`);
    // il token di un PG si muove di una casella libera su ogni mappa giocatori
    for (const id of pgIds) {
      T.host.activate(id); await flush(40);
      const s = T.dmW.ms(id)!;
      const t = s.tokens.find((t) => t.kind === "pg");
      if (!t) continue;
      T.p1.c.send({ t: "move", map: id, id: t.id, x: t.x, y: t.y }); await flush();
      assert.equal(T.p2.w.ms(id)!.tokens.find((x) => x.id === t.id)!.x, t.x);
    }
  }]);
  return cases;
}
