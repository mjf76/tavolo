// Trasporto PeerJS (server pubblico PeerJS per l'incontro, poi WebRTC diretto).
// Prefisso e comportamento identici al Tavolo VTT a file unico: i due si parlano.
import Peer, { type DataConnection } from "peerjs";
import { rnd4 } from "../core/util.ts";
import type { ClientTransport, Conn, HostStatus, HostTransport } from "./transport.ts";

export const PEER_PREFIX = "tavolovtt-mjf76-";

function wrap(c: DataConnection): Conn {
  return {
    get open() { return c.open; },
    send: (m) => { c.send(m); },
    onData: (fn) => { c.on("data", fn); },
    onClose: (fn) => { c.on("close", fn); },
    close: () => c.close(),
  };
}

export class PeerHost implements HostTransport {
  code = "";
  private peer: Peer | null = null;
  private st: ((s: HostStatus, code: string) => void)[] = [];
  private cn: ((c: Conn) => void)[] = [];
  private er: ((m: string) => void)[] = [];
  /** chiamato quando il codice cambia perché occupato */
  onCodeChange: ((code: string) => void) | null = null;

  start(code: string): void { this.code = code; this.open(0); }
  private status(s: HostStatus) { this.st.forEach((f) => f(s, this.code)); }
  private open(n: number) {
    this.status("connecting");
    const peer = new Peer(PEER_PREFIX + this.code);
    this.peer = peer;
    peer.on("open", () => this.status("open"));
    peer.on("error", (e: { type: string }) => {
      if (e.type === "unavailable-id") {
        this.status("disconnected");
        peer.destroy();
        if (n < 4) setTimeout(() => this.open(n + 1), 3000);
        else { this.code = rnd4(); this.onCodeChange?.(this.code); this.open(0); }
      } else this.er.forEach((f) => f("Rete: " + e.type));
    });
    peer.on("disconnected", () => {
      this.status("disconnected");
      setTimeout(() => { try { peer.reconnect(); } catch { /* già distrutto */ } }, 1000);
    });
    peer.on("connection", (c) => { const w = wrap(c); this.cn.forEach((f) => f(w)); });
  }
  onStatus(fn: (s: HostStatus, code: string) => void) { this.st.push(fn); }
  onConnection(fn: (c: Conn) => void) { this.cn.push(fn); }
  onError(fn: (m: string) => void) { this.er.push(fn); }
  destroy() { this.peer?.destroy(); this.peer = null; }
}

export class PeerClient implements ClientTransport {
  conn: Conn | null = null;
  private peer: Peer | null = null;
  private code = "";
  private op: ((c: Conn) => void)[] = [];
  private da: ((m: unknown) => void)[] = [];
  private lo: (() => void)[] = [];
  private fa: ((m: string) => void)[] = [];
  private er: ((m: string) => void)[] = [];
  private dead = false;

  private retryT: ReturnType<typeof setTimeout> | undefined;
  private gen = 0;

  connect(code: string): void {
    this.code = code;
    const peer = new Peer();
    this.peer = peer;
    peer.on("error", (e: { type: string }) => {
      // DM non (ancora) collegato: lo si dice e si riprova, così la TV si ricollega da sola
      if (e.type === "peer-unavailable") {
        this.fa.forEach((f) => f("Nessun DM con il codice " + code + " — riprovo… (controlla il codice se non si collega)"));
        this.retry(4000);
      } else this.er.forEach((f) => f("Rete: " + e.type));
    });
    peer.on("open", () => this.dial());
    peer.on("disconnected", () => { if (!this.dead) setTimeout(() => { try { peer.reconnect(); } catch { /* distrutto */ } }, 1000); });
  }
  private retry(ms: number) {
    clearTimeout(this.retryT);
    this.retryT = setTimeout(() => this.dial(), ms);
  }
  private dial() {
    if (this.dead || !this.peer || this.peer.disconnected) { if (!this.dead) this.retry(3000); return; }
    clearTimeout(this.retryT);
    const g = ++this.gen;
    const c = this.peer.connect(PEER_PREFIX + this.code, { reliable: true });
    const w = wrap(c);
    this.conn = w;
    // se in 10 s non si apre, si riprova da capo
    const guard = setTimeout(() => { if (g === this.gen && !c.open) { try { c.close(); } catch { /* niente */ } this.dial(); } }, 10000);
    c.on("open", () => { clearTimeout(guard); if (g === this.gen) this.op.forEach((f) => f(w)); });
    c.on("data", (d) => { if (g === this.gen) this.da.forEach((f) => f(d)); });
    c.on("close", () => {
      clearTimeout(guard);
      if (this.dead || g !== this.gen) return;
      this.lo.forEach((f) => f());
      this.retry(3000);
    });
  }
  onOpen(fn: (c: Conn) => void) { this.op.push(fn); }
  onData(fn: (m: unknown) => void) { this.da.push(fn); }
  onLost(fn: () => void) { this.lo.push(fn); }
  onFatal(fn: (m: string) => void) { this.fa.push(fn); }
  onError(fn: (m: string) => void) { this.er.push(fn); }
  destroy() { this.dead = true; clearTimeout(this.retryT); this.peer?.destroy(); this.peer = null; }
}
