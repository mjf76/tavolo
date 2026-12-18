// Trasporto in memoria: per i test e l'harness multi-client senza rete.
// Consegna asincrona (microtask) e copia strutturata, come un canale vero.
import type { ClientTransport, Conn, HostStatus, HostTransport } from "./transport.ts";

const hosts = new Map<string, MemoryHost>();

const copy = (m: unknown): unknown => structuredClone(m);

class End implements Conn {
  peer: End | null = null;
  open = true;
  private d: ((m: unknown) => void)[] = [];
  private c: (() => void)[] = [];
  /** messaggi inviati (per i test) */
  sent: unknown[] = [];
  send(m: unknown) {
    if (!this.open || !this.peer) throw new Error("connessione chiusa");
    this.sent.push(m);
    const p = this.peer, v = copy(m);
    queueMicrotask(() => { if (p.open) p.d.forEach((f) => f(v)); });
  }
  onData(fn: (m: unknown) => void) { this.d.push(fn); }
  onClose(fn: () => void) { this.c.push(fn); }
  close() {
    if (!this.open) return;
    this.open = false;
    const p = this.peer;
    queueMicrotask(() => { this.c.forEach((f) => f()); if (p && p.open) { p.open = false; p.c.forEach((f) => f()); } });
  }
}

export class MemoryHost implements HostTransport {
  code = "";
  private cn: ((c: Conn) => void)[] = [];
  private st: ((s: HostStatus, code: string) => void)[] = [];
  start(code: string) {
    this.code = code;
    hosts.set(code, this);
    queueMicrotask(() => this.st.forEach((f) => f("open", code)));
  }
  /** usato dal client */
  accept(): End {
    const a = new End(), b = new End();
    a.peer = b; b.peer = a;
    this.cn.forEach((f) => f(a));
    return b;
  }
  onStatus(fn: (s: HostStatus, code: string) => void) { this.st.push(fn); }
  onConnection(fn: (c: Conn) => void) { this.cn.push(fn); }
  onError() { /* nessun errore di rete in memoria */ }
  destroy() { hosts.delete(this.code); }
}

export class MemoryClient implements ClientTransport {
  conn: Conn | null = null;
  private op: ((c: Conn) => void)[] = [];
  private da: ((m: unknown) => void)[] = [];
  private lo: (() => void)[] = [];
  private fa: ((m: string) => void)[] = [];
  connect(code: string) {
    queueMicrotask(() => {
      const h = hosts.get(code);
      if (!h) { this.fa.forEach((f) => f("Nessun DM con il codice " + code)); return; }
      const c = h.accept();
      this.conn = c;
      c.onData((m) => this.da.forEach((f) => f(m)));
      c.onClose(() => this.lo.forEach((f) => f()));
      this.op.forEach((f) => f(c));
    });
  }
  onOpen(fn: (c: Conn) => void) { this.op.push(fn); }
  onData(fn: (m: unknown) => void) { this.da.push(fn); }
  onLost(fn: () => void) { this.lo.push(fn); }
  onFatal(fn: (m: string) => void) { this.fa.push(fn); }
  onError() { /* niente */ }
  destroy() { this.conn?.close(); }
}

/** attende che tutte le consegne in coda siano avvenute */
export const flush = async (n = 20): Promise<void> => { for (let i = 0; i < n; i++) await new Promise<void>((r) => setTimeout(r, 0)); };
