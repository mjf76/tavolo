// Preparazione (PC): costruzione del pacchetto. Porting della sezione PREPARAZIONE del VTT originale.
import { applyGridSize, calibra, gt, guessPpg, periodi, unita } from "../core/grid.ts";
import { freeSpot, numera, placeParty, tp } from "../core/tokens.ts";
import { emptyCampagna, type Mappa, type Token, type GridType } from "../core/types.ts";
import { clone, fmt, mb, md, uid } from "../core/util.ts";
import { b64Blob, parseUvtt } from "../core/uvtt.ts";
import { buildZip, packFileName, readZip } from "../pack/zip.ts";
import { detectGrid, imgFromBlob, scaleBlob, smallDataURL } from "../render/media.ts";
import type { MapState } from "../session/world.ts";
import type { Engine } from "./engine.ts";

type FileHandle = { name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }> };
type Picker = {
  showOpenFilePicker?: (o: unknown) => Promise<FileHandle[]>;
  showSaveFilePicker?: (o: unknown) => Promise<FileHandle>;
};
const PICK_TYPES = [{ description: "Pacchetto Tavolo", accept: { "application/zip": [".zip"] } }];
const PG_COLORS = ["#3a7bd5", "#2fa36b", "#d07a2a", "#9b4dca", "#c9a227", "#d04070"];

export class Prep {
  e: Engine;
  sel: string | null = null;
  fileHandle: FileHandle | null = null;
  unsaved = false;
  fileName = "";
  fileStatus = "Nessun pacchetto aperto";
  calib: { n: number; pts: [number, number][] } | null = null;
  /** ultimo numero di caselle per la calibrazione: resta anche quando il pannello si ricrea */
  calN = 5;

  constructor(e: Engine) {
    this.e = e;
    addEventListener("beforeunload", (ev) => { if (this.unsaved) { ev.preventDefault(); ev.returnValue = ""; } });
    addEventListener("keydown", (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === "s") { ev.preventDefault(); void this.save(false); } });
  }
  get w() { return this.e.w; }
  get C() { return this.e.w.C; }
  get map(): Mappa | undefined { return this.w.getMap(this.sel); }
  get ms(): MapState | null { return this.w.ms(this.sel); }

  /** segna modifiche e aggiorna la revisione della mappa selezionata (i client la riscaricano) */
  dirty(): void {
    this.unsaved = true;
    const m = this.map;
    if (m) m.rev = Date.now();
    this.fileStatus = (this.fileName || "Pacchetto non salvato") + " · modifiche da salvare";
    this.w.emit();
  }

  hooks() {
    return {
      drop: () => this.dirty(),
      tapDoor: (s: MapState, i: number) => { s.m.doors[i].closed = !s.m.doors[i].closed; s.doors[i] = s.m.doors[i].closed; this.dirty(); },
      tapLuce: (s: MapState, i: number) => { const l = s.m.luci![i]; l.on = l.on === false; s.luci[i] = l.on; this.dirty(); },
      calib: (s: MapState, px: number, py: number) => this.calibClick(s.m, px, py),
    };
  }

  // ---------------- pacchetto ----------------
  reset(): void {
    for (const k in this.w.A) delete this.w.A[k];
    for (const k in this.w.MS) delete this.w.MS[k];
    this.sel = null; this.w.cur = null; this.unsaved = false;
  }
  newPack(): void {
    if (this.unsaved && !confirm("Ci sono modifiche non salvate. Ricominciare?")) return;
    this.reset();
    this.w.C = emptyCampagna();
    this.fileHandle = null; this.fileName = ""; this.fileStatus = "Nuovo pacchetto";
    this.w.emit();
  }
  async openPicker(fallback: () => void): Promise<void> {
    if (this.unsaved && !confirm("Ci sono modifiche non salvate. Aprire un altro pacchetto?")) return;
    const P = window as unknown as Picker;
    if (!P.showOpenFilePicker) { fallback(); return; }
    try {
      const [h] = await P.showOpenFilePicker({ types: PICK_TYPES });
      this.fileHandle = h;
      await this.load(await h.getFile());
    } catch (err) { if ((err as Error).name !== "AbortError") this.e.toast("Errore: " + (err as Error).message, 6000); }
  }
  async load(file: File): Promise<void> {
    this.e.overlay("Apertura…");
    try {
      this.reset();
      const p = await readZip(file, file.name);
      Object.assign(this.w.A, p.A);
      this.w.C = p.C;
      this.fileName = file.name;
      this.fileStatus = file.name + " (" + mb(file) + ")";
      this.unsaved = false;
      if (this.C.mappe[0]) this.select(this.C.mappe[0].id);
    } catch (err) { this.e.toast("Non riesco ad aprirlo: " + (err as Error).message, 6000); }
    this.e.overlay(null);
    this.w.emit();
  }
  async save(as: boolean): Promise<void> {
    for (const m of this.C.mappe) {
      if (!this.w.A[m.id] || !this.w.A[m.id].full) { if (!confirm(`La mappa "${m.nome}" non ha immagine. Salvo lo stesso?`)) return; break; }
    }
    this.e.overlay("Salvataggio…");
    try {
      const blob = await buildZip(this.C, this.w.A);
      const P = window as unknown as Picker;
      if (P.showSaveFilePicker) {
        if (as || !this.fileHandle) this.fileHandle = await P.showSaveFilePicker({ suggestedName: packFileName(this.C), types: PICK_TYPES });
        const wr = await this.fileHandle!.createWritable();
        await wr.write(blob); await wr.close();
        this.fileName = this.fileHandle!.name;
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = packFileName(this.C); a.click();
        this.fileName = packFileName(this.C) + " (scaricato)";
      }
      this.unsaved = false;
      this.fileStatus = this.fileName + " · salvato (" + mb(blob) + ")";
      this.e.toast("Salvato");
    } catch (err) { if ((err as Error).name !== "AbortError") this.e.toast("Errore di salvataggio: " + (err as Error).message, 6000); }
    this.e.overlay(null);
  }

  // ---------------- PG, libreria, atmosfere ----------------
  addPG(): void {
    this.C.pg.push({ id: uid(), nome: "", giocatore: "", colore: PG_COLORS[this.C.pg.length % PG_COLORS.length], raggio: 0, img: null });
    this.dirty();
  }
  delPG(id: string): void {
    const p = this.w.getPG(id);
    if (!confirm("Eliminare " + ((p && p.nome) || "questo PG") + "?")) return;
    this.C.pg = this.C.pg.filter((q) => q.id !== id);
    this.C.mappe.forEach((m) => (m.tokens = (m.tokens || []).filter((t) => t.pg !== id)));
    for (const s of Object.values(this.w.MS)) s.tokens = s.m.tokens;
    this.dirty();
  }
  async pgImg(id: string, f: File): Promise<void> { const p = this.w.getPG(id); if (!p) return; p.img = await smallDataURL(f); this.dirty(); }
  async libAdd(files: File[]): Promise<void> {
    this.C.libreria = this.C.libreria || [];
    for (const f of files)
      this.C.libreria.push({ id: uid(), nome: f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), img: await smallDataURL(f, 200), taglia: 1 });
    this.dirty();
    this.e.toast(files.length + " token aggiunti");
  }
  libDel(id: string): void {
    const x = (this.C.libreria || []).find((y) => y.id === id);
    if (!x || !confirm("Togliere " + x.nome + " dalla libreria?")) return;
    this.C.libreria = (this.C.libreria || []).filter((y) => y !== x);
    // i token già piazzati tengono immagine e nome
    this.C.mappe.forEach((m) => (m.tokens || []).forEach((t) => { if (t.lib === x.id) { t.img = x.img; t.nome = t.nome || x.nome; delete t.lib; } }));
    this.dirty();
  }
  atmoAdd(files: File[]): void {
    this.C.atmosfere = this.C.atmosfere || [];
    files.forEach((f) => {
      const id = uid();
      this.w.A["atmo:" + id] = { audio: f };
      this.C.atmosfere!.push({ id, nome: f.name.replace(/\.[^.]+$/, ""), mime: f.type || "audio/mpeg" });
    });
    this.dirty();
  }
  atmoDel(id: string): void {
    this.C.atmosfere = (this.C.atmosfere || []).filter((x) => x.id !== id);
    delete this.w.A["atmo:" + id];
    this.dirty();
  }

  // ---------------- mappe ----------------
  addMap(): void {
    const m: Mappa = { id: uid(), nome: "Nuova mappa", ruoli: { tavolo: true, pg: true }, w: 0, h: 0, walls: [], doors: [], fog: false, anim: false, raggi: {}, tokens: [], mime: {}, rev: Date.now() };
    this.C.mappe.push(m);
    this.w.A[m.id] = {};
    this.dirty();
    this.select(m.id);
  }
  select(id: string): void {
    this.sel = id; this.w.cur = id;
    const s = this.w.ms(id);
    const a = this.w.A[id];
    if (s && !s.img && a && a.full) void imgFromBlob(a.full).then((im) => { s.img = im; this.w.emit(); });
    this.w.emit();
    this.e.stage?.fit();
  }
  /** ricrea lo stato runtime dopo un cambio di geometria */
  private refresh(m: Mappa): void { this.w.resetMS(m.id); this.select(m.id); }
  delMap(): void {
    const m = this.map;
    if (!m || !confirm('Eliminare la mappa "' + m.nome + '"?')) return;
    this.C.mappe = this.C.mappe.filter((x) => x !== m);
    delete this.w.A[m.id];
    this.w.resetMS(m.id);
    this.sel = null; this.w.cur = null;
    this.dirty();
  }
  private async setFull(m: Mappa, blob: Blob, src: string): Promise<HTMLImageElement> {
    const im = await imgFromBlob(blob);
    let full = blob;
    if (Math.max(im.naturalWidth, im.naturalHeight) > 4096 || blob.size > 12e6) full = await scaleBlob(im, 4096, 0.9);
    const A = (this.w.A[m.id] = this.w.A[m.id] || {});
    A.full = full; m.mime.full = full.type; m.src = src; m.pxW = im.naturalWidth; m.pxH = im.naturalHeight;
    if (!A.light || m.lightAuto) { A.light = await scaleBlob(im, 1600, 0.8); m.mime.light = "image/jpeg"; m.lightAuto = true; }
    return im;
  }
  async loadFull(f: File): Promise<void> {
    const m = this.map;
    if (!m) return;
    try {
      if (/\.(uvtt|dd2vtt|json)$/i.test(f.name)) {
        const u = parseUvtt(JSON.parse(await f.text()));
        if (!u.image) { this.e.toast('Questo .uvtt non contiene l\'immagine: caricala prima e usa poi "Muri da un altro .uvtt"', 6000); return; }
        await this.setFull(m, b64Blob(u.image), f.name);
        m.uvtt = true; m.ppg = (m.pxW as number) / u.w; m.offX = 0; m.offY = 0; m.w = u.w; m.h = u.h;
        m.walls = u.walls; m.doors = u.doors; m.luci = u.luci;
        if (u.walls.length) m.fog = true;
        this.e.toast(`Mappa ${u.w}×${u.h} quadretti, ${u.walls.length} muri, ${u.doors.length} porte`);
      } else {
        const im = await this.setFull(m, f, f.name);
        m.uvtt = false; m.walls = []; m.doors = []; m.gridType = "sq";
        this.e.overlay("Leggo la griglia…");
        const gr = await detectGrid(im, f.name);
        this.e.overlay(null);
        if (gr) { m.ppg = +gr.ppg.toFixed(4); m.offX = +gr.offX.toFixed(2); m.offY = +gr.offY.toFixed(2); }
        else { m.ppg = guessPpg(im.naturalWidth, im.naturalHeight); m.offX = 0; m.offY = 0; }
        m.w = +(((m.pxW as number) - m.offX) / m.ppg).toFixed(4);
        m.h = +(((m.pxH as number) - m.offY) / m.ppg).toFixed(4);
        this.e.toast(gr
          ? `Griglia letta dal${gr.src}: ${fmt(m.w)} × ${fmt(m.h)} caselle (${fmt(m.ppg)} px). Controlla la griglia gialla.`
          : `Nessuna griglia disegnata: ho stimato ${fmt(m.w)} × ${fmt(m.h)} caselle. Se sai quante sono, scrivile al passo 2 in "caselle in larghezza" (oppure mettile nel nome del file, es. _32x18).`, 9000);
      }
      if (!m.nome || m.nome === "Nuova mappa") m.nome = f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
      this.dirty();
      this.refresh(m);
    } catch (err) { this.e.overlay(null); this.e.toast("Errore: " + (err as Error).message, 5000); }
  }
  async loadWalls(f: File): Promise<void> {
    const m = this.map;
    if (!m) return;
    try {
      const u = parseUvtt(JSON.parse(await f.text()));
      if (m.w && (Math.abs(u.w - m.w) > 0.05 || Math.abs(u.h - m.h) > 0.05) && !confirm(`I muri sono per ${u.w}×${u.h} quadretti, la mappa è ${m.w}×${m.h}. Uso comunque le misure dei muri?`)) return;
      m.w = u.w; m.h = u.h;
      if (m.pxW) { m.ppg = m.pxW / u.w; m.offX = 0; m.offY = 0; }
      m.uvtt = true; m.walls = u.walls; m.doors = u.doors; m.luci = u.luci; m.fog = true;
      this.dirty();
      this.refresh(m);
      this.e.toast(`${u.walls.length} muri, ${u.doors.length} porte`);
    } catch (err) { this.e.toast("Errore: " + (err as Error).message, 5000); }
  }
  private applyGrid(m: Mappa): void { applyGridSize(m); this.dirty(); this.refresh(m); }
  setPpg(v: number): void { const m = this.map; if (!m || !(v >= 5)) return; m.ppg = v; this.applyGrid(m); }
  setCols(v: number): void { const m = this.map; if (!m || !(v >= 1)) return; m.ppg = +(((m.pxW as number) - (m.offX || 0)) / v).toFixed(4); this.applyGrid(m); }
  setOff(axis: "x" | "y", v: number): void {
    const m = this.map;
    if (!m) return;
    const [px, py] = periodi({ gridType: m.gridType, ppg: m.ppg || 100 });
    if (axis === "x") m.offX = +md(v, px).toFixed(2); else m.offY = +md(v, py).toFixed(2);
    this.applyGrid(m);
  }
  setGridType(g: GridType): void {
    const m = this.map;
    if (!m) return;
    m.gridType = g;
    this.applyGrid(m);
    this.e.toast(g === "sq" ? "Griglia quadrata" : "Griglia a esagoni: ora calibra con 2 clic sui centri", 5000);
  }
  toggleCalib(n: number): void {
    const m = this.map;
    if (!m || !m.pxW) return;
    if (this.calib) { this.calib = null; this.w.emit(); return; }
    this.calib = { n: Math.max(1, Math.round(n || 5)), pts: [] };
    this.e.toast(gt(m) === "sq" ? "Clic su un incrocio della griglia disegnata" : "Clic al centro di un esagono", 6000);
    this.w.emit();
  }
  private calibClick(m: Mappa, px: number, py: number): boolean {
    if (!this.calib) return false;
    this.calib.pts.push([px, py]);
    if (this.calib.pts.length < 2) { this.e.toast("Ora il secondo punto, " + this.calib.n + " " + unita(m) + " più in là"); return true; }
    const r = calibra(m, this.calib.pts[0], this.calib.pts[1], this.calib.n);
    this.calib = null;
    if (!r) { this.e.toast("Punti troppo vicini"); this.w.emit(); return true; }
    m.ppg = r.ppg; m.offX = r.offX; m.offY = r.offY;
    this.applyGrid(m);
    this.e.toast(`Calibrata: ${fmt(m.ppg)} px per casella → ${fmt(m.w)} × ${fmt(m.h)} ${unita(m)}`, 6000);
    return true;
  }
  setAnim(on: boolean): void { const m = this.map!; m.anim = on; if (!on && this.w.A[m.id]) { delete this.w.A[m.id].video; delete m.mime.video; } this.dirty(); }
  setVideo(f: File): void {
    const m = this.map!; (this.w.A[m.id] = this.w.A[m.id] || {}).video = f; m.mime.video = f.type || "video/mp4"; this.dirty();
    if (f.size > 40e6) this.e.toast("Video da " + mb(f) + ": per la Fire Stick conviene ridurlo a 1080p", 6000);
  }
  setAudio(f: File | null): void {
    const m = this.map!; const A = (this.w.A[m.id] = this.w.A[m.id] || {});
    if (f) { A.audio = f; m.mime.audio = f.type || "audio/mpeg"; } else { delete A.audio; delete m.mime.audio; }
    this.dirty();
  }
  async setLight(f: File): Promise<void> {
    const m = this.map!; const im = await imgFromBlob(f);
    const A = (this.w.A[m.id] = this.w.A[m.id] || {});
    A.light = Math.max(im.naturalWidth, im.naturalHeight) > 2400 ? await scaleBlob(im, 2048, 0.82) : f;
    m.mime.light = A.light.type; m.lightAuto = false; this.dirty();
  }
  setFog(on: boolean): void { const m = this.map!; m.fog = on; this.dirty(); this.refresh(m); }
  setBuio(on: boolean): void { const m = this.map!; m.buio = on; this.dirty(); const s = this.w.MS[m.id]; if (s) this.e.fog.recompute(s); }
  setRaggio(pgId: string, v: string): void {
    const m = this.map!; m.raggi = m.raggi || {};
    if (v === "") delete m.raggi[pgId]; else m.raggi[pgId] = +v;
    this.dirty();
  }
  party(): void {
    const s = this.ms;
    if (!s || !s.m.w) { this.e.toast("Prima carica la mappa"); return; }
    if (!this.C.pg.length) { this.e.toast("Prima aggiungi i PG"); return; }
    const [cx, cy] = this.e.stage!.viewCenter(s);
    const n = placeParty(this.C, s.m, s.tokens, cx, cy);
    this.dirty();
    this.e.fog.recompute(s);
    this.e.toast(n ? n + " PG posizionati" : "I PG sono già sulla mappa");
  }
  async addToken(o: { lib: string; nome: string; colore: string; taglia: number; hidden: boolean; img: File | null }): Promise<void> {
    const s = this.ms;
    if (!s || !s.m.w) { this.e.toast("Prima carica la mappa"); return; }
    const [cx, cy] = this.e.stage!.viewCenter(s);
    const img = o.img ? await smallDataURL(o.img) : null;
    const L = o.lib ? (this.C.libreria || []).find((x) => x.id === o.lib) : undefined;
    const t: Token = { id: uid(), kind: "npc", colore: o.colore, hidden: o.hidden, x: cx, y: cy };
    if (L) { t.lib = L.id; t.nome = numera(this.C, s.tokens, o.nome.trim() || L.nome); if (img) t.img = img; }
    else { t.nome = numera(this.C, s.tokens, o.nome.trim() || "Mostro"); t.taglia = o.taglia; t.img = img; }
    [t.x, t.y] = freeSpot(this.C, s.m, s.tokens, cx, cy, tp(this.C, t).taglia);
    s.tokens.push(t);
    this.dirty();
  }
  tokEdit(id: string, patch: Partial<Token>): void { const t = this.ms?.tokens.find((x) => x.id === id); if (!t) return; Object.assign(t, patch); this.dirty(); }
  tokDel(id: string): void { const s = this.ms; if (!s) return; s.tokens.splice(s.tokens.findIndex((x) => x.id === id), 1); this.dirty(); }
  tokDup(id: string): void {
    const s = this.ms; const t = s?.tokens.find((x) => x.id === id);
    if (!s || !t) return;
    const n = clone(t); n.id = uid(); n.marks = [];
    n.nome = numera(this.C, s.tokens, String(tp(this.C, t).nome).replace(/ \d+$/, ""));
    [n.x, n.y] = freeSpot(this.C, s.m, s.tokens, t.x + 1, t.y, tp(this.C, t).taglia);
    s.tokens.push(n);
    this.dirty();
  }
}
