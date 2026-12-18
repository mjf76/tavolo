// DM = host della sessione. Porting di hostStart/hostData/pushTo/hostMove/… del VTT originale.
import { blocked } from "../core/geometry.ts";
import { freeSpot, numera, placeParty, tp } from "../core/tokens.ts";
import type { ClientRole, Token } from "../core/types.ts";
import { uid } from "../core/util.ts";
import { isObj, metaOf, type ToClient } from "../net/protocol.ts";
import type { Conn, HostTransport } from "../net/transport.ts";
import type { MapState, World } from "./world.ts";

export interface HostConn {
  c: Conn;
  role?: ClientRole;
  /** asset già inviati a questo client (mappa:rev:versione, atmo:id) */
  sent: Set<string>;
  /** mappa mostrata dal client */
  cur?: string;
}

export interface KV {
  get(k: string): string | null;
  set(k: string, v: string): void;
  del(k: string): void;
}
export const memoryKV = (): KV => {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), del: (k) => void m.delete(k) };
};

export interface HostUI {
  toast(msg: string, ms?: number): void;
  /** carica l'immagine della mappa per lo schermo del DM */
  loadImage?(b: Blob): Promise<CanvasImageSource>;
}

export type GridVis = { dm: boolean | null; tavolo: boolean | null; pg: boolean | null };

export class Host {
  conns: HostConn[] = [];
  active: { tavolo: string | null; pg: string | null } = { tavolo: null, pg: null };
  audioDM = true;
  gridV: GridVis = { dm: null, tavolo: null, pg: null };
  /** null = audio della mappa · 'off' = silenzio · id = atmosfera */
  atmoSel: string | null = null;
  status: "connecting" | "open" | "disconnected" = "connecting";
  private expT: Record<string, ReturnType<typeof setTimeout>> = {};

  w: World;
  net: HostTransport;
  ui: HostUI;
  kv: KV;
  constructor(w: World, net: HostTransport, ui: HostUI, kv: KV = memoryKV()) {
    this.w = w; this.net = net; this.ui = ui; this.kv = kv;
  }

  get code(): string { return this.net.code; }

  start(code: string): void {
    this.net.onStatus((s) => {
      this.status = s;
      if (s === "open") this.ui.toast("Pronto · codice " + this.net.code);
      this.w.emit();
    });
    this.net.onError((m) => this.ui.toast(m, 4000));
    this.net.onConnection((c) => {
      const hc: HostConn = { c, sent: new Set() };
      c.onData((d) => this.onData(hc, d));
      c.onClose(() => { this.conns = this.conns.filter((x) => x !== hc); this.w.emit(); });
    });
    this.net.start(code);
  }

  private send(hc: HostConn, m: ToClient): void { try { hc.c.send(m); } catch { /* connessione chiusa */ } }
  bcast(mapId: string, msg: ToClient): void { this.conns.forEach((c) => { if (c.cur === mapId) this.send(c, msg); }); }
  private toRole(role: ClientRole, msg: ToClient): number {
    const n = this.conns.filter((c) => c.role === role);
    n.forEach((c) => this.send(c, msg));
    return n.length;
  }
  count(role: ClientRole): number { return this.conns.filter((c) => c.role === role).length; }

  // ---------------- nebbia e zone esplorate ----------------
  private expKey(id: string): string { return "tv-exp:" + (this.w.C.nome || "") + ":" + id + ":" + (this.w.getMap(id)?.rev || ""); }
  recompute(s: MapState): void {
    this.w.fog.recompute(s);
    if (!s.m.fog) return;
    clearTimeout(this.expT[s.id]);
    this.expT[s.id] = setTimeout(() => { const u = this.w.fog.expURL(s); if (u) this.kv.set(this.expKey(s.id), u); }, 1500);
  }
  private restoreExp(s: MapState): void {
    if (!s.m.fog || s.expRest) return;
    s.expRest = true;
    const u = this.kv.get(this.expKey(s.id));
    if (u) this.w.fog.loadExp(s, u, () => this.bcast(s.id, this.stateOf(s)));
  }
  stateOf(s: MapState): ToClient {
    return { t: "state", map: s.id, tokens: s.tokens, doors: s.doors, luci: s.luci, buio: !!s.m.buio, exp: this.w.fog.expURL(s) };
  }

  // ---------------- invio della mappa ----------------
  async pushTo(hc: HostConn): Promise<void> {
    const id = hc.role ? this.active[hc.role] : null;
    if (!id) { this.send(hc, { t: "idle" }); return; }
    const m = this.w.getMap(id)!, s = this.w.ms(id)!, a = this.w.AA(id);
    const key = id + ":" + m.rev + ":" + (m.ver || "");
    if (!hc.sent.has(key)) {
      hc.sent.add(key);
      this.send(hc, { t: "map", m: metaOf(m) });
      this.send(hc, { t: "ver", map: id, video: hc.role === "tavolo" && !!a.video });
      const img = hc.role === "tavolo" ? a.full || a.light : a.light || a.full;
      if (img) this.send(hc, { t: "asset", map: id, k: "img", mime: img.type, buf: await img.arrayBuffer() });
      if (hc.role === "tavolo" && a.video) this.send(hc, { t: "asset", map: id, k: "video", mime: a.video.type, buf: await a.video.arrayBuffer() });
      if (hc.role === "tavolo" && a.audio) this.send(hc, { t: "asset", map: id, k: "audio", mime: a.audio.type, buf: await a.audio.arrayBuffer() });
    }
    if (hc.role === "tavolo") { this.send(hc, { t: "vol", on: this.audioDM }); await this.sendAtmo(hc); }
    this.send(hc, { t: "gridv", on: hc.role ? this.gridV[hc.role] : null });
    this.send(hc, this.stateOf(s));
    this.send(hc, { t: "show", map: id });
    hc.cur = id;
  }

  onData(hc: HostConn, d: unknown): void {
    if (!isObj(d)) return;
    if (d.t === "hello") {
      hc.role = d.role === "tavolo" ? "tavolo" : "pg";
      if (!this.conns.includes(hc)) this.conns.push(hc);
      this.send(hc, { t: "camp", nome: this.w.C.nome, pg: this.w.C.pg, libreria: this.w.C.libreria || [] });
      void this.pushTo(hc);
      this.w.emit();
      return;
    }
    if (!hc.role) return;
    if (d.t === "move") this.move(String(d.map), String(d.id), +(d.x as number), +(d.y as number), "pg", hc);
  }

  // ---------------- azioni del DM ----------------
  move(mapId: string, id: string, x: number, y: number, who: "dm" | "pg", hc?: HostConn): void {
    const s = this.w.ms(mapId);
    if (!s) return;
    const t = s.tokens.find((t) => t.id === id);
    if (!t) return;
    if (who === "pg" && (t.kind !== "pg" || !Number.isFinite(x) || !Number.isFinite(y) || blocked(this.w.segs(s), t.x, t.y, x, y))) {
      if (hc) this.send(hc, { t: "move", map: mapId, id, x: t.x, y: t.y });
      return;
    }
    t.x = x; t.y = y;
    this.recompute(s);
    this.bcast(mapId, { t: "move", map: mapId, id, x, y });
    this.w.emit();
  }
  door(mapId: string, i: number): void {
    const s = this.w.ms(mapId)!;
    s.doors[i] = !s.doors[i];
    this.recompute(s);
    this.bcast(mapId, { t: "doors", map: mapId, doors: s.doors });
    this.w.emit();
  }
  luce(mapId: string, i: number): void {
    const s = this.w.ms(mapId)!;
    s.luci[i] = !s.luci[i];
    this.recompute(s);
    this.bcast(mapId, { t: "luci", map: mapId, luci: s.luci });
    this.ui.toast(s.luci[i] ? "Luce accesa" : "Luce spenta");
    this.w.emit();
  }
  buio(mapId: string, on: boolean): void {
    const s = this.w.ms(mapId)!;
    s.m.buio = on;
    this.recompute(s);
    this.bcast(mapId, { t: "buio", map: mapId, on });
    this.ui.toast(on ? "Buio: si vede solo con scurovisione, torce e fuochi" : "Buio tolto");
    this.w.emit();
  }
  tokens(mapId: string): void {
    const s = this.w.ms(mapId)!;
    this.recompute(s);
    this.bcast(mapId, { t: "tokens", map: mapId, tokens: s.tokens });
    this.w.emit();
  }
  tokEdit(mapId: string, id: string, patch: Partial<Token>): void {
    const s = this.w.ms(mapId)!;
    const t = s.tokens.find((x) => x.id === id);
    if (!t) return;
    Object.assign(t, patch);
    this.tokens(mapId);
  }
  tokDel(mapId: string, id: string): void {
    const s = this.w.ms(mapId)!;
    const i = s.tokens.findIndex((x) => x.id === id);
    if (i >= 0) s.tokens.splice(i, 1);
    this.tokens(mapId);
  }
  tokDup(mapId: string, id: string): void {
    const s = this.w.ms(mapId)!;
    const t = s.tokens.find((x) => x.id === id);
    if (!t) return;
    const n: Token = JSON.parse(JSON.stringify(t));
    n.id = uid(); n.marks = [];
    n.nome = numera(this.w.C, s.tokens, String(tp(this.w.C, t).nome).replace(/ \d+$/, ""));
    [n.x, n.y] = freeSpot(this.w.C, s.m, s.tokens, t.x + 1, t.y, tp(this.w.C, t).taglia);
    s.tokens.push(n);
    this.tokens(mapId);
  }
  addFromLib(mapId: string, libId: string, cx: number, cy: number, hidden: boolean): void {
    const s = this.w.ms(mapId)!;
    const x = (this.w.C.libreria || []).find((l) => l.id === libId);
    if (!x) return;
    const [px, py] = freeSpot(this.w.C, s.m, s.tokens, cx, cy, +(x.taglia as number) || 1);
    s.tokens.push({ id: uid(), kind: "npc", lib: x.id, nome: numera(this.w.C, s.tokens, x.nome), hidden, x: px, y: py });
    this.tokens(mapId);
    this.ui.toast(x.nome + (hidden ? " aggiunto (nascosto)" : " aggiunto"));
  }
  addPlain(mapId: string, nome: string, colore: string, taglia: number, cx: number, cy: number, hidden: boolean): void {
    const s = this.w.ms(mapId)!;
    const [x, y] = freeSpot(this.w.C, s.m, s.tokens, cx, cy, taglia);
    s.tokens.push({ id: uid(), kind: "npc", nome: numera(this.w.C, s.tokens, nome.trim() || "Mostro"), colore, taglia, hidden, x, y });
    this.tokens(mapId);
  }
  party(mapId: string, cx: number, cy: number): number {
    const s = this.w.ms(mapId)!;
    const n = placeParty(this.w.C, s.m, s.tokens, cx, cy);
    this.tokens(mapId);
    this.ui.toast(n ? n + " PG posizionati" : "I PG sono già qui");
    return n;
  }
  rivelaTutti(mapId: string): number {
    const s = this.w.ms(mapId)!;
    let n = 0;
    s.tokens.forEach((t) => { if (t.hidden) { t.hidden = false; n++; } });
    if (n) this.tokens(mapId);
    this.ui.toast(n ? n + " token rivelati" : "Nessun token nascosto");
    return n;
  }
  resetFog(mapId: string): void {
    const s = this.w.ms(mapId)!;
    this.w.fog.reset(s);
    this.kv.del(this.expKey(mapId));
    this.bcast(mapId, { t: "resetfog", map: mapId });
  }

  /** il DM apre una mappa: la vede lui e la ricevono tavolo e/o giocatori se è spuntata per loro */
  activate(id: string): void {
    const m = this.w.getMap(id);
    const s = this.w.ms(id);
    if (!m || !s) return;
    this.w.cur = id;
    this.loadDMImage(s);
    this.recompute(s);
    this.restoreExp(s);
    if (m.ruoli.tavolo) this.active.tavolo = id;
    if (m.ruoli.pg) this.active.pg = id;
    this.conns.forEach((c) => { if (c.role && this.active[c.role] === id && c.cur !== id) void this.pushTo(c); });
    this.w.emit();
  }
  private loadDMImage(s: MapState): void {
    if (s.img || !this.ui.loadImage) return;
    const a = this.w.AA(s.id);
    const b = a.light || a.full;
    if (b) void this.ui.loadImage(b).then((im) => { s.img = im; this.w.emit(); });
  }
  setVer(id: string, vid: string): void {
    const m = this.w.getMap(id), s = this.w.ms(id);
    if (!m || !s || (m.ver || "") === vid) return;
    m.ver = vid;
    s.img = null;
    this.loadDMImage(s);
    this.conns.forEach((c) => { if (c.cur === id) void this.pushTo(c); });
    this.ui.toast("Versione: " + ((m.versioni || []).find((v) => v.id === vid) || { nome: m.verNome || "Base" }).nome);
    this.w.emit();
  }

  // ---------------- audio e griglia ----------------
  private async sendAtmo(hc: HostConn): Promise<void> {
    const sel = this.atmoSel;
    if (sel && sel !== "off" && !hc.sent.has("atmo:" + sel)) {
      const b = this.w.A["atmo:" + sel]?.audio;
      if (b) { hc.sent.add("atmo:" + sel); this.send(hc, { t: "atmoA", id: sel, mime: b.type || "audio/mpeg", buf: await b.arrayBuffer() }); }
    }
    this.send(hc, { t: "atmo", id: sel });
  }
  setAtmo(sel: string | null, lab: string): void {
    this.atmoSel = sel;
    const n = this.conns.filter((c) => c.role === "tavolo");
    n.forEach((c) => void this.sendAtmo(c));
    this.ui.toast(n.length ? lab + " ▶ tavolo" : "Nessun tavolo collegato");
    this.w.emit();
  }
  setAudio(on: boolean): void {
    this.audioDM = on;
    this.toRole("tavolo", { t: "vol", on });
    this.ui.toast(on ? "Audio del tavolo acceso" : "Audio del tavolo spento");
    this.w.emit();
  }
  sfx(k: string, lab: string): void {
    const n = this.toRole("tavolo", { t: "sfx", k });
    this.ui.toast(n ? lab + " ▶ tavolo" : "Nessun tavolo collegato");
  }
  gridEff(role: keyof GridVis): boolean { const v = this.gridV[role]; return v !== null ? v : true; }
  setGrid(role: keyof GridVis, on: boolean | null): void {
    this.gridV[role] = on;
    if (role !== "dm") this.toRole(role, { t: "gridv", on });
    this.w.emit();
  }
  resetGrid(): void { this.gridV = { dm: null, tavolo: null, pg: null }; this.toRole("tavolo", { t: "gridv", on: null }); this.toRole("pg", { t: "gridv", on: null }); this.w.emit(); }
}
