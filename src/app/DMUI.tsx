// Vista DM (telefono): barra in basso e pannelli Mappe, Token, Audio, Altro, Griglia, Codici.
import { useState } from "react";
import { SFXL } from "../audio/table.ts";
import { useWorld } from "./engine.ts";
import type { TokSel } from "./TokenSheet.tsx";

type Sheet = null | "maps" | "tokM" | "tok" | "aud" | "alt" | "grid" | "codes";

export function DMUI({ onTok }: { onTok: (t: TokSel | null) => void }) {
  const e = useWorld();
  const h = e.host;
  const [sh, setSh] = useState<Sheet>("maps");
  const open = (x: Sheet) => { onTok(null); setSh(sh === x ? null : x); };
  const close = () => setSh(null);
  const w = e.w, s = w.curMS, cur = w.getMap(w.cur);
  const center = (): [number, number] => (s && e.stage ? e.stage.viewCenter(s) : [0.5, 0.5]);
  const [hid, setHid] = useState(true);
  const [nt, setNt] = useState({ nome: "", col: "#b03030", tag: 1 });
  if (!h) return e.overlayMsg ? null : <div id="hud"><div id="badge">Apertura…</div></div>;
  const badge = (cur ? cur.nome : "") + (h.status === "open" ? "  ·  " + h.code : "  ·  connessione…");

  return (
    <>
      <div id="hud"><div id="badge">{badge}</div></div>
      <div id="bar">
        <button className="pri" onClick={() => open("maps")}>Mappe</button>
        <button onClick={() => open("tokM")}>Token</button>
        <button onClick={() => open("aud")}>Audio</button>
        <button onClick={() => open("alt")}>Altro</button>
        <button className="sm" title="Adatta: tutta la mappa sullo schermo" onClick={() => e.stage?.fit()}>⤢</button>
      </div>

      {sh === "maps" && (
        <div className="sheet"><button className="x sm" onClick={close}>✕</button><h3>Mappe</h3>
          <div>
            {w.C.mappe.map((m) => {
              const where = [h.active.tavolo === m.id ? "TV" : "", h.active.pg === m.id ? "PG" : ""].filter(Boolean).join(" + ");
              return (
                <div key={m.id}>
                  <div className={"mrow" + (m.id === w.cur ? " on" : "")} onClick={() => { h.activate(m.id); e.stage?.fit(); close(); }}>
                    <span>{m.nome}<br /><small style={{ color: "var(--mut)" }}>
                      {m.ruoli.tavolo ? "TV " : ""}{m.ruoli.pg ? "PG " : ""}{!m.ruoli.tavolo && !m.ruoli.pg ? "solo DM" : ""}{w.A[m.id]?.video ? " · animata" : ""}
                    </small></span>
                    <span style={{ fontSize: 12 }}>{where ? "in onda: " + where : ""}</span>
                  </div>
                  {(m.versioni || []).length > 0 && m.id === w.cur && (
                    <div className="vrow">
                      {[{ id: "", nome: m.verNome || "Base" }, ...m.versioni!].map((x) => (
                        <button key={x.id} className={"sm" + ((m.ver || "") === x.id ? " on" : "")} onClick={() => h.setVer(m.id, x.id)}>{x.nome}</button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="st" style={{ color: "var(--mut)", fontSize: 12, marginTop: 8 }}>Toccando una mappa la vedi tu; tavolo e giocatori la ricevono solo se è spuntata per loro, altrimenti restano sull'ultima.</div>
          <div style={{ marginTop: 12 }}><button className="sm" onClick={() => { if (s && confirm("Azzerare le zone esplorate?")) h.resetFog(s.id); }}>Azzera zone esplorate di questa mappa</button></div>
        </div>
      )}

      {sh === "tokM" && (
        <div className="sheet"><button className="x sm" onClick={close}>✕</button><h3>Token</h3>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button className="pri" onClick={() => setSh("tok")}>+ Aggiungi token</button>
            <button onClick={() => { if (s) { const [x, y] = center(); h.party(s.id, x, y); } }}>Party qui</button>
            <button title="Rende visibili ai giocatori tutti i token nascosti di questa mappa" onClick={() => s && h.rivelaTutti(s.id)}>Rivela tutti</button>
          </div>
          <div style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>Tocca un token sulla mappa per segni, torcia (PG), mostra/nascondi, duplica, elimina.</div>
        </div>
      )}

      {sh === "tok" && (
        <div className="sheet"><button className="x sm" onClick={close}>✕</button><h3>Nuovo token</h3>
          <label className="ck"><input type="checkbox" checked={hid} onChange={(ev) => setHid(ev.target.checked)} /> Entra nascosto a tavolo e giocatori</label>
          {(w.C.libreria || []).length > 0 && (
            <div className="lib">
              {(w.C.libreria || []).map((x) => (
                <button key={x.id} onClick={() => { if (s) { const [cx, cy] = center(); h.addFromLib(s.id, x.id, cx, cy, hid); } }}>
                  <img src={x.img || ""} /><span>{x.nome}</span>
                </button>
              ))}
            </div>
          )}
          <div style={{ fontSize: 12, color: "var(--mut)", margin: "6px 0" }}>Oppure un token senza immagine:</div>
          <div className="g2">
            <div><label>Nome</label><input value={nt.nome} onChange={(ev) => setNt({ ...nt, nome: ev.target.value })} /></div>
            <div><label>Colore</label><input type="color" value={nt.col} onChange={(ev) => setNt({ ...nt, col: ev.target.value })} /></div>
            <div><label>Taglia</label><select value={nt.tag} onChange={(ev) => setNt({ ...nt, tag: +ev.target.value })}>
              <option value={1}>1</option><option value={2}>2×2</option><option value={3}>3×3</option><option value={4}>4×4</option></select></div>
          </div>
          <button className="pri" style={{ marginTop: 10, width: "100%" }} onClick={() => {
            if (!s) return; const [cx, cy] = center(); h.addPlain(s.id, nt.nome, nt.col, nt.tag, cx, cy, hid); setNt({ ...nt, nome: "" }); close();
          }}>Aggiungi al centro della vista</button>
        </div>
      )}

      {sh === "aud" && (
        <div className="sheet"><button className="x sm" onClick={close}>✕</button><h3>Audio (dal tavolo)</h3>
          <button onClick={() => h.setAudio(!h.audioDM)}>{h.audioDM ? "🔊 Audio acceso" : "🔇 Audio spento"}</button>
          <div style={{ fontSize: 13, color: "var(--acc)", margin: "10px 0 0" }}>Atmosfera</div>
          <div className="lib">
            {([[null, "🗺️", "Audio della mappa"], ...(w.C.atmosfere || []).map((a) => [a.id, "🎶", a.nome]), ["off", "🔇", "Silenzio"]] as [string | null, string, string][]).map(([id, ic, lab]) => (
              <button key={String(id)} className={h.atmoSel === id ? "on" : ""} onClick={() => h.setAtmo(id, lab)}>
                <span style={{ fontSize: 28 }}>{ic}</span><span>{lab}</span>
              </button>
            ))}
          </div>
          <div style={{ fontSize: 13, color: "var(--acc)" }}>Effetti sonori</div>
          <div className="lib">
            {SFXL.map(([k, ic, lab]) => (
              <button key={k} onClick={() => h.sfx(k, lab)}><span style={{ fontSize: 28 }}>{ic}</span><span>{lab}</span></button>
            ))}
          </div>
          <div style={{ fontSize: 12, color: "var(--mut)" }}>Si sente solo dalla TV (serve aver premuto OK sul telecomando a inizio sessione). L'atmosfera resta attiva anche cambiando mappa, finché non scegli "Audio della mappa".</div>
        </div>
      )}

      {sh === "alt" && (
        <div className="sheet"><button className="x sm" onClick={close}>✕</button><h3>Altro</h3>
          <div className="row" style={{ justifyContent: "flex-start" }}>
            <button onClick={() => setSh("grid")}># Griglia</button>
            <button onClick={() => setSh("codes")}>Codici</button>
            <button onClick={() => {
              if (!s) return;
              if (!s.m.fog) { e.toast("Questa mappa non ha la fog of war"); return; }
              h.buio(s.id, !s.m.buio);
            }}>🌙 Buio: {s && s.m.buio ? "sì" : "no"}</button>
          </div>
          <div style={{ fontSize: 12, color: "var(--mut)", marginTop: 6 }}>Buio (notte o interni, solo mappe con fog): i PG vedono solo con la loro scurovisione e dove arrivano torce e fuochi.</div>
        </div>
      )}

      {sh === "grid" && (
        <div className="sheet"><button className="x sm" onClick={close}>✕</button><h3>Griglia</h3>
          <div style={{ fontSize: 13, color: "var(--mut)", marginBottom: 8 }}>Appoggia o togli lo strato di griglia, per ciascuno schermo.</div>
          <label className="ck"><input type="checkbox" checked={h.gridEff("dm")} onChange={(ev) => h.setGrid("dm", ev.target.checked)} /> Sul mio schermo (DM)</label>
          <label className="ck"><input type="checkbox" checked={h.gridEff("tavolo")} onChange={(ev) => h.setGrid("tavolo", ev.target.checked)} /> Sul tavolo (TV)</label>
          <label className="ck"><input type="checkbox" checked={h.gridEff("pg")} onChange={(ev) => h.setGrid("pg", ev.target.checked)} /> Sui telefoni dei giocatori</label>
          <button className="sm" style={{ marginTop: 8 }} onClick={() => h.resetGrid()}>Torna all'impostazione della mappa</button>
        </div>
      )}

      {sh === "codes" && <Codes close={close} />}
    </>
  );
}

function Codes({ close }: { close: () => void }) {
  const e = useWorld();
  const h = e.host!;
  const base = location.origin + location.pathname;
  const link = base + "?c=" + h.code;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Tavolo", text: "Entra al tavolo:", url: link });
      else { await navigator.clipboard.writeText(link); e.toast("Link copiato"); }
    } catch { /* annullato */ }
  };
  return (
    <div className="sheet"><button className="x sm" onClick={close}>✕</button><h3>Codici</h3>
      <div style={{ fontSize: 34, letterSpacing: 8, margin: "4px 0 10px" }}>{h.code}</div>
      <div>Tavolo collegati: <b>{h.count("tavolo")}</b> · Giocatori: <b>{h.count("pg")}</b></div>
      <p style={{ fontSize: 13, color: "var(--mut)" }}>Fire Stick, la prima volta: apri <b>{base.replace(/^https?:\/\//, "")}?r=t</b>, inserisci il codice e salva la pagina tra i preferiti. Le volte dopo basta aprire il preferito: si ricollega da sola (il codice resta lo stesso).</p>
      <p style={{ fontSize: 13, color: "var(--mut)" }}>Giocatori: mandagli questo link, scelgono da soli il PG.</p>
      <div className="row" style={{ justifyContent: "flex-start" }}><button className="pri" onClick={() => void share()}>Condividi link giocatori</button></div>
    </div>
  );
}
