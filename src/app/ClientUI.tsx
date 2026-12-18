// Viste Tavolo (TV) e Giocatore (telefono).
import { useEffect, useState } from "react";
import { lsGet, lsSet } from "../core/util.ts";
import { useWorld } from "./engine.ts";

async function fullscreen(pg: boolean) {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch { /* non permesso */ }
  if (pg) { try { await (screen.orientation as ScreenOrientation & { lock(o: string): Promise<void> }).lock("landscape"); } catch { /* non supportato */ } }
}

export function ClientUI() {
  const e = useWorld();
  const pg = e.role === "pg";
  const st = e.stage;
  const w = e.w;
  const [, tick] = useState(0);

  // il giocatore sceglie il suo PG (ricordato sul telefono)
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (!pg || !st || st.myPG) return;
    const saved = lsGet<string>("tv-pg");
    if (saved && w.getPG(saved)) { st.myPG = saved; setPicking(false); w.emit(); }
    else if (w.C.pg.length) setPicking(true);
  });
  const choose = (id: string) => { if (st) st.myPG = id; lsSet("tv-pg", id); setPicking(false); w.emit(); };

  // telefono in orizzontale e a schermo intero
  const [ruotaNo, setRuotaNo] = useState(false);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    addEventListener("resize", f);
    document.addEventListener("fullscreenchange", f);
    return () => { removeEventListener("resize", f); document.removeEventListener("fullscreenchange", f); };
  }, []);
  const ruota = pg && !ruotaNo && (innerHeight > innerWidth || !document.fullscreenElement);

  const name = pg ? (st && w.getPG(st.myPG)?.nome) || "Giocatore" : "";
  return (
    <>
      <div id="hud">
        {name && <div id="badge" onDoubleClick={() => { lsSet("tv-pg", null); if (st) st.myPG = null; setPicking(true); }}>{name}</div>}
        {!name && <div id="badge" className="hide" />}
        {pg && <button onClick={() => { if (st) st.playerZoom = Math.min(60, st.playerZoom + 3); w.dirty = true; }}>−</button>}
        {pg && <button onClick={() => { if (st) st.playerZoom = Math.max(5, st.playerZoom - 2); w.dirty = true; }}>+</button>}
        <button onClick={() => void fullscreen(pg)}>⛶</button>
      </div>
      {picking && (
        <div id="pick" className="sheet"><h3>Chi sei?</h3>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            {w.C.pg.map((p) => (
              <button key={p.id} onClick={() => choose(p.id)}>
                <span className="dot" style={{ display: "inline-block", background: p.colore }} /> {p.nome}<br />
                <small style={{ color: "var(--mut)" }}>{p.giocatore || ""}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {ruota && !picking && (
        <div id="ruota" style={{ position: "fixed", left: 12, right: 12, bottom: 16, zIndex: 6, background: "#000d", border: "1px solid var(--line)", borderRadius: 12, padding: 14, textAlign: "center" }}>
          <div style={{ fontSize: 32 }}>📱↻</div>
          <div style={{ margin: "6px 0 10px" }}>Per giocare meglio <b>gira il telefono in orizzontale</b> e metti lo schermo intero.</div>
          <button className="pri" onClick={() => void fullscreen(true).then(() => setTimeout(() => tick((x) => x + 1), 400))}>{document.fullscreenElement ? "Fatto" : "Schermo intero"}</button>{" "}
          <button onClick={() => setRuotaNo(true)}>Più tardi</button>
        </div>
      )}
      {e.role === "tavolo" && e.audioHint && (
        <div id="audioHint" style={{ position: "fixed", right: 12, bottom: 12, zIndex: 6, background: "#000c", border: "1px solid var(--line)", borderRadius: 10, padding: "8px 12px", fontSize: 14 }}>🔊 Premi OK sul telecomando per attivare l'audio</div>
      )}
    </>
  );
}
