// Livello di trasporto astratto: la logica di sessione non sa se sotto c'è PeerJS (internet),
// un server locale in LAN o un canale in memoria (test). Messaggi = oggetti strutturati
// (possono contenere ArrayBuffer per gli asset).

export interface Conn {
  readonly open: boolean;
  send(msg: unknown): void;
  onData(fn: (msg: unknown) => void): void;
  onClose(fn: () => void): void;
  close(): void;
}

export type HostStatus = "connecting" | "open" | "disconnected";

export interface HostTransport {
  /** avvia l'ascolto con il codice di 4 cifre; può cambiarlo se è occupato */
  start(code: string): void;
  readonly code: string;
  onStatus(fn: (s: HostStatus, code: string) => void): void;
  onConnection(fn: (c: Conn) => void): void;
  onError(fn: (msg: string) => void): void;
  destroy(): void;
}

export interface ClientTransport {
  /** si collega al DM con quel codice; richiama onOpen a ogni (ri)collegamento */
  connect(code: string): void;
  readonly conn: Conn | null;
  onOpen(fn: (c: Conn) => void): void;
  onData(fn: (msg: unknown) => void): void;
  /** collegamento perso (si riprova da soli) */
  onLost(fn: () => void): void;
  /** errore definitivo, es. nessun DM con quel codice */
  onFatal(fn: (msg: string) => void): void;
  onError(fn: (msg: string) => void): void;
  destroy(): void;
}
