// Motore dell'app: un solo mondo per dispositivo, più la parte di rete del ruolo scelto.
import { useEffect, useReducer } from "react";
import { TableAudio } from "../audio/table.ts";
import type { ClientRole, Role } from "../core/types.ts";
import { lsGet, lsSet, rnd4 } from "../core/util.ts";
import { PeerClient, PeerHost } from "../net/peer.ts";
import type { ClientTransport, HostTransport } from "../net/transport.ts";
import { readZip } from "../pack/zip.ts";
import { CanvasFog } from "../render/fog.ts";
import { browserMedia, imgFromBlob } from "../render/media.ts";
import { Stage } from "../render/stage.ts";
import { Client } from "../session/client.ts";
import { Host, type KV } from "../session/host.ts";
import { World } from "../session/world.ts";
import { Prep } from "./prep.ts";

export const localKV: KV = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* quota */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* niente */ } },
};

/** fabbrica dei trasporti: oggi PeerJS, domani anche il server locale in LAN */
export interface TransportFactory { host(): HostTransport; client(): ClientTransport }
export const peerTransports: TransportFactory = { host: () => new PeerHost(), client: () => new PeerClient() };

export class Engine {
  w = new World();
  fog = new CanvasFog(this.w);
  stage: Stage | null = null;
  host: Host | null = null;
  client: Client | null = null;
  prep: Prep | null = null;
  audio: TableAudio | null = null;
  net: TransportFactory = peerTransports;
  toastMsg: { m: string; id: number } | null = null;
  overlayMsg: string | null = null;
  audioHint = false;
  private toastT: ReturnType<typeof setTimeout> | undefined;

  constructor() { this.w.fog = this.fog; }

  get role(): Role | null { return this.w.role; }

  toast = (m: string, ms = 2600): void => {
    const id = Date.now();
    this.toastMsg = { m, id };
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => { if (this.toastMsg?.id === id) { this.toastMsg = null; this.w.emit(); } }, ms);
    this.w.emit();
  };
  overlay = (m: string | null): void => { this.overlayMsg = m; this.w.emit(); };

  attachCanvas(cv: HTMLCanvasElement): void {
    if (this.stage) return;
    const st = new Stage(cv, this.w, this.fog);
    this.stage = st;
    st.hooks.toast = this.toast;
    addEventListener("resize", () => { st.resize(); if (this.role === "tavolo") st.fit(); });
    document.addEventListener("fullscreenchange", () => st.resize());
    st.start();
  }

  // ---------------- ruoli ----------------
  enterPrep(): void {
    this.w.role = "prep";
    this.prep = new Prep(this);
    this.w.emit();
  }

  async enterDM(file: Blob, name: string): Promise<void> {
    this.w.role = "dm";
    this.w.emit();
    void wake();
    this.overlay("Apertura pacchetto…");
    try {
      const p = await readZip(file, name);
      this.w.C = p.C; this.w.A = p.A;
      this.overlay(null);
      const net = this.net.host();
      if (net instanceof PeerHost) net.onCodeChange = (c) => lsSet("tv-code", c);
      const host = new Host(this.w, net, { toast: this.toast, loadImage: imgFromBlob }, localKV);
      this.host = host;
      const code = lsGet<string>("tv-code") || rnd4();
      lsSet("tv-code", code);
      host.start(code);
      this.toast(p.C.pg.length + " PG, " + p.C.mappe.length + " mappe");
      this.w.emit();
    } catch (e) {
      this.overlay("Pacchetto non valido: " + (e as Error).message);
    }
  }

  enterClient(role: ClientRole, code: string): void {
    lsSet("tv-last", { code, role });
    this.w.role = role;
    const cl = new Client(this.w, role, this.net.client(), browserMedia, {
      toast: this.toast,
      overlay: this.overlay,
      fit: () => this.stage?.fit(),
      audio: () => this.audio?.apply(),
      sfx: (k) => this.audio?.sfx(k),
      campagna: () => this.w.emit(),
      videoBlocked: (v) => {
        this.overlay("Premi OK sul telecomando per avviare l'animazione");
        const go = () => { void v.play(); this.overlay(null); };
        addEventListener("pointerdown", go, { once: true });
        addEventListener("keydown", go, { once: true });
      },
    });
    this.client = cl;
    if (role === "tavolo") this.audio = new TableAudio(cl, (on) => { this.audioHint = on; this.w.emit(); });
    void wake();
    cl.start(code);
    this.w.emit();
  }
}

export async function wake(): Promise<void> {
  try { await (navigator as Navigator & { wakeLock?: { request(t: string): Promise<unknown> } }).wakeLock?.request("screen"); } catch { /* non supportato */ }
}

export const engine = new Engine();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && engine.role && engine.role !== "prep") void wake();
});

/** ridisegna il componente quando il mondo cambia */
export function useWorld(): Engine {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => engine.w.subscribe(force), []);
  return engine;
}

// solo in sviluppo: accesso dalla console per le prove multi-client
if (import.meta.env.DEV) (window as unknown as { __tavolo: Engine }).__tavolo = engine;
