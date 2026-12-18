// Tavolo (TV) e giocatori = client. Porting di clientStart/connect/clientData del VTT originale.
import type { ClientRole } from "../core/types.ts";
import { isObj, mapFromMeta, type MapMeta, type ToHost } from "../net/protocol.ts";
import type { ClientTransport } from "../net/transport.ts";
import type { World } from "./world.ts";
import type { Token, PG, LibItem } from "../core/types.ts";

/** creazione dei media: nel browser elementi veri, nei test finti */
export interface MediaPort {
  image(b: Blob): Promise<CanvasImageSource>;
  video(b: Blob): HTMLVideoElement;
  audio(b: Blob): HTMLAudioElement;
}

export interface ClientUI {
  toast(msg: string, ms?: number): void;
  overlay(msg: string | null): void;
  /** il tavolo deve inquadrare tutta la mappa */
  fit?(): void;
  /** lo stato dell'audio va riapplicato (solo tavolo) */
  audio?(): void;
  sfx?(k: string): void;
  /** campagna ricevuta: il giocatore sceglie il PG */
  campagna?(): void;
  /** il video non parte da solo (autoplay bloccato) */
  videoBlocked?(v: HTMLVideoElement): void;
}

export class Client {
  audioOn = true;
  atmoSel: string | null = null;
  /** atmosfere ricevute: id → elemento audio */
  ATMO: Record<string, HTMLAudioElement> = {};
  /** griglia imposta dal DM per questo ruolo (null = impostazione della mappa) */
  gridOv: boolean | null = null;
  /** token che il giocatore sta trascinando (non va sovrascritto dagli aggiornamenti) */
  dragging: string | null = null;
  private pending: { id: string; map: string; ox: number; oy: number; h: ReturnType<typeof setTimeout> } | null = null;
  connected = false;

  w: World;
  role: ClientRole;
  net: ClientTransport;
  media: MediaPort;
  ui: ClientUI;
  constructor(w: World, role: ClientRole, net: ClientTransport, media: MediaPort, ui: ClientUI) {
    this.w = w; this.role = role; this.net = net; this.media = media; this.ui = ui;
  }

  start(code: string): void {
    this.net.onOpen((c) => { c.send({ t: "hello", role: this.role } satisfies ToHost); this.connected = true; this.ui.overlay(null); this.w.emit(); });
    this.net.onData((d) => this.onData(d));
    this.net.onLost(() => { this.connected = false; this.ui.overlay("Collegamento perso — riprovo…"); this.w.emit(); });
    this.net.onFatal((m) => this.ui.overlay(m));
    this.net.onError((m) => this.ui.toast(m, 4000));
    this.ui.overlay("Collegamento al DM…");
    this.net.connect(code);
  }

  send(m: ToHost): boolean {
    const c = this.net.conn;
    if (c && c.open) { c.send(m); return true; }
    this.ui.toast("Non connesso al DM");
    return false;
  }

  /** il giocatore ha spostato il proprio token: lo dice al DM e, se non risponde entro 4 s, lo rimette dov'era */
  moveMine(mapId: string, id: string, x: number, y: number, ox: number, oy: number): void {
    this.send({ t: "move", map: mapId, id, x, y });
    const s = this.w.ms(mapId);
    if (s) this.w.fog.recompute(s);
    if (this.pending) clearTimeout(this.pending.h);
    const p = {
      id, map: mapId, ox, oy,
      h: setTimeout(() => {
        const st = this.w.ms(mapId);
        const t = st?.tokens.find((t) => t.id === id);
        if (st && t) { t.x = ox; t.y = oy; this.w.fog.recompute(st); }
        this.pending = null;
        this.ui.toast("Il DM non ha ricevuto la mossa: il suo telefono è in standby o ha cambiato scheda?", 6000);
        this.w.emit();
      }, 4000),
    };
    this.pending = p;
  }

  onData(d: unknown): void {
    if (!isObj(d)) return;
    const w = this.w;
    switch (d.t) {
      case "camp":
        w.C.nome = String(d.nome || "");
        w.C.pg = (d.pg as PG[]) || [];
        w.C.libreria = (d.libreria as LibItem[]) || [];
        this.ui.campagna?.();
        w.emit();
        return;
      case "idle": w.cur = null; w.emit(); return;
      case "vol": this.audioOn = !!d.on; this.ui.audio?.(); return;
      case "atmoA": {
        const au = this.media.audio(new Blob([d.buf as ArrayBuffer], { type: String(d.mime) }));
        au.loop = true;
        this.ATMO[String(d.id)] = au;
        this.ui.audio?.();
        return;
      }
      case "atmo": this.atmoSel = (d.id as string | null) ?? null; this.ui.audio?.(); return;
      case "gridv": this.gridOv = (d.on as boolean | null) ?? null; w.emit(); return;
      case "sfx": if (this.role === "tavolo") this.ui.sfx?.(String(d.k)); return;
      case "map": {
        const m = d.m as MapMeta;
        const old = w.getMap(m.id);
        if (old && old.rev !== m.rev) { w.resetMS(m.id); w.C.mappe = w.C.mappe.filter((x) => x.id !== m.id); }
        if (!w.getMap(m.id)) w.C.mappe.push(mapFromMeta(m));
        w.ms(m.id);
        this.ui.overlay("Carico la mappa…");
        return;
      }
    }
    const s = typeof d.map === "string" ? w.ms(d.map) : null;
    if (!s) return;
    switch (d.t) {
      case "ver":
        if (s.video) { s.video.pause(); s.video = null; }
        if (s.audio) { s.audio.pause(); s.audio = null; }
        w.emit();
        return;
      case "asset": {
        const b = new Blob([d.buf as ArrayBuffer], { type: String(d.mime) });
        if (d.k === "img") void this.media.image(b).then((im) => { s.img = im; w.emit(); });
        else if (d.k === "audio") {
          const au = this.media.audio(b);
          au.loop = true;
          s.audio = au;
          if (w.cur === s.id) this.ui.audio?.();
        } else {
          const v = this.media.video(b);
          s.video = v;
          v.addEventListener?.("playing", () => setTimeout(() => { if (w.cur === s.id) this.ui.audio?.(); }, 1500), { once: true });
          const p = v.play?.();
          if (p && typeof p.catch === "function") p.catch(() => this.ui.videoBlocked?.(v));
        }
        return;
      }
      case "state":
        s.tokens = d.tokens as Token[];
        s.doors = d.doors as boolean[];
        if (d.luci) s.luci = d.luci as boolean[];
        s.m.buio = !!d.buio;
        w.fog.loadExp(s, (d.exp as string | null) ?? null, () => w.emit());
        w.emit();
        return;
      case "luci": s.luci = d.luci as boolean[]; w.fog.recompute(s); w.emit(); return;
      case "buio": s.m.buio = !!d.on; w.fog.recompute(s); w.emit(); return;
      case "show": {
        const prev = w.curMS;
        if (prev && prev.id !== s.id) { prev.video?.pause(); prev.audio?.pause(); }
        w.cur = s.id;
        if (s.video) s.video.play()?.catch?.(() => {});
        this.ui.overlay(null);
        if (this.role === "tavolo") { this.ui.fit?.(); this.ui.audio?.(); }
        w.emit();
        return;
      }
      case "move": {
        if (this.pending && this.pending.id === d.id) { clearTimeout(this.pending.h); this.pending = null; }
        const t = s.tokens.find((t) => t.id === d.id);
        if (t && this.dragging !== t.id) { t.x = +(d.x as number); t.y = +(d.y as number); }
        w.fog.recompute(s);
        w.emit();
        return;
      }
      case "tokens": s.tokens = d.tokens as Token[]; w.fog.recompute(s); w.emit(); return;
      case "doors": s.doors = d.doors as boolean[]; w.fog.recompute(s); w.emit(); return;
      case "resetfog": w.fog.reset(s); w.emit(); return;
    }
  }
}
