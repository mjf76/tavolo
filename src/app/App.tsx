import { useEffect, useRef, useState } from "react";
import { engine, useWorld } from "./engine.ts";
import { lsGet } from "../core/util.ts";
import { PrepPane } from "./PrepPane.tsx";
import { DMUI } from "./DMUI.tsx";
import { ClientUI } from "./ClientUI.tsx";
import { TokenSheet, type TokSel } from "./TokenSheet.tsx";

export function App() {
  const e = useWorld();
  const role = e.role;
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [tok, setTok] = useState<TokSel | null>(null);

  useEffect(() => {
    if (!role || !cvRef.current) return;
    e.attachCanvas(cvRef.current);
    const st = e.stage!;
    st.hooks.tapToken = (s, t) => setTok({ map: s.id, id: t.id });
    if (role === "prep" && e.prep) Object.assign(st.hooks, e.prep.hooks());
    if (role === "dm") {
      st.bottomPad = 60;
      st.gridVisible = () => (e.host ? e.host.gridEff("dm") : true);
      st.hooks.drop = (s, t, nx, ny) => e.host?.move(s.id, t.id, nx, ny, "dm");
      st.hooks.tapDoor = (s, i) => e.host?.door(s.id, i);
      st.hooks.tapLuce = (s, i) => e.host?.luce(s.id, i);
    }
    if (role === "tavolo" || role === "pg") {
      st.gridVisible = () => { const v = e.client?.gridOv; return v !== null && v !== undefined ? v : true; };
    }
    if (role === "pg") {
      st.hooks.dragStart = (t) => { if (e.client) e.client.dragging = t.id; };
      st.hooks.dragEnd = () => { if (e.client) e.client.dragging = null; };
      st.hooks.drop = (s, t, nx, ny, ox, oy) => e.client?.moveMine(s.id, t.id, nx, ny, ox, oy);
    }
    st.resize();
  }, [role]);

  return (
    <>
      {!role && <Start />}
      <div id="stage" className={role ? "" : "hide"}><canvas id="cv" ref={cvRef} /></div>
      {role === "prep" && <PrepPane onTok={setTok} />}
      {role === "dm" && <DMUI onTok={setTok} />}
      {(role === "tavolo" || role === "pg") && <ClientUI />}
      {tok && (role === "dm" || role === "prep") && <TokenSheet sel={tok} close={() => setTok(null)} />}
      {e.overlayMsg && <div id="overlay">{e.overlayMsg}</div>}
      {e.toastMsg && <div id="toast">{e.toastMsg.m}</div>}
    </>
  );
}

function Start() {
  const last = lsGet<{ code: string; role: string }>("tv-last");
  const [code, setCode] = useState(last?.code || "");
  const dmIn = useRef<HTMLInputElement>(null);
  const go = (role: "tavolo" | "pg") => {
    const c = code.trim();
    if (!/^\d{4}$/.test(c)) { engine.toast("Inserisci il codice di 4 cifre"); return; }
    engine.enterClient(role, c);
  };
  return (
    <div id="start">
      <h1>Tavolo</h1>
      <div className="row">
        <button onClick={() => engine.enterPrep()}>Preparazione (PC)</button>
        <button className="pri" onClick={() => dmIn.current?.click()}>DM</button>
        <input ref={dmIn} type="file" accept=".zip,application/zip" className="hide"
          onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void engine.enterDM(f, f.name); }} />
      </div>
      <div style={{ color: "var(--mut)", fontSize: 13, marginTop: 10 }}>Tavolo e giocatori: codice di 4 cifre</div>
      <div className="row">
        <input id="inCode" inputMode="numeric" maxLength={4} placeholder="····" value={code} onChange={(ev) => setCode(ev.target.value)} />
      </div>
      <div className="row">
        <button onClick={() => go("tavolo")}>Tavolo</button>
        <button onClick={() => go("pg")}>Giocatore</button>
      </div>
    </div>
  );
}

/** avvio da link: ?c=1234 (giocatore), ?r=t (tavolo col codice salvato), ?c=1234&r=t */
export function autoStart(): void {
  const q = new URLSearchParams(location.search);
  let c = q.get("c");
  const last = lsGet<{ code: string }>("tv-last");
  if (!c && q.get("r") === "t" && last && last.code) c = last.code;
  if (c && /^\d{4}$/.test(c)) { engine.enterClient(q.get("r") === "t" ? "tavolo" : "pg", c); return; }
  // solo in sviluppo: ?dm=/__pack/dl0 apre il pacchetto come DM senza scegliere il file
  const dm = q.get("dm"), prep = q.get("prep");
  if (import.meta.env.DEV && prep && prep.startsWith("/__pack/")) {
    engine.enterPrep();
    void fetch(prep).then((r) => r.blob()).then((b) => engine.prep!.load(new File([b], prep.slice(8) + ".tavolo.zip")));
    return;
  }
  if (import.meta.env.DEV && dm && dm.startsWith("/__pack/")) {
    engine.overlay("Scarico il pacchetto…");
    void fetch(dm).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("HTTP " + r.status))))
      .then((b) => engine.enterDM(b, dm))
      .catch((err) => engine.overlay("Pacchetto non trovato: " + (err as Error).message));
  }
}
