// Vista Preparazione (PC): pannello a sinistra, mappa a destra.
import { useEffect, useRef, useState } from "react";
import { gt } from "../core/grid.ts";
import { tp } from "../core/tokens.ts";
import type { GridType } from "../core/types.ts";
import { fmt, mb } from "../core/util.ts";
import { useWorld } from "./engine.ts";
import type { TokSel } from "./TokenSheet.tsx";

const files = (ev: React.ChangeEvent<HTMLInputElement>): File[] => { const f = [...(ev.target.files || [])]; ev.target.value = ""; return f; };

export function PrepPane({ onTok }: { onTok: (t: TokSel | null) => void }) {
  const e = useWorld();
  const P = e.prep!;
  const C = e.w.C;
  const openIn = useRef<HTMLInputElement>(null);
  useEffect(() => { document.body.classList.add("prep"); e.stage?.resize(); return () => document.body.classList.remove("prep"); }, []);
  void onTok;
  return (
    <div id="prepPane">
      <div className="row" style={{ justifyContent: "flex-start" }}>
        <button onClick={() => P.newPack()}>Nuova</button>
        <button onClick={() => void P.openPicker(() => openIn.current?.click())}>Apri…</button>
        <button className="pri" onClick={() => void P.save(false)}>Salva</button>
        <button onClick={() => void P.save(true)}>Salva come…</button>
      </div>
      <div className="st">{P.fileStatus}</div>
      <input ref={openIn} type="file" accept=".zip,.tavolo" className="hide" onChange={(ev) => { const [f] = files(ev); if (f) { P.fileHandle = null; void P.load(f); } }} />

      <h2>Campagna</h2>
      <input style={{ width: "100%" }} placeholder="Nome campagna / avventura" value={C.nome || ""} onChange={(ev) => { C.nome = ev.target.value; P.dirty(); }} />

      <h2>Personaggi</h2>
      <div className="pgrow" style={{ fontSize: 11, color: "var(--mut)", marginBottom: 2 }}><span>PG</span><span>Giocatore</span><span>Colore</span><span>👁 Vista</span><span /></div>
      <div className="st" style={{ marginBottom: 6 }}>Vista in caselle: vuoto o 0 = illimitata · 8 = torcia (12 m) · 12 = scurovisione 18 m · 24 = 36 m. Si può cambiare mappa per mappa (passo 5). Sulla mappa la vedi come cerchio tratteggiato.</div>
      <datalist id="visteList"><option value="0">illimitata</option><option value="4">6 m</option><option value="8">12 m – torcia</option><option value="12">18 m – scurovisione</option><option value="24">36 m – scurovisione superiore</option></datalist>
      {C.pg.map((p) => (
        <div key={p.id}>
          <div className="pgrow">
            <input value={p.nome} placeholder="PG" onChange={(ev) => { p.nome = ev.target.value; P.dirty(); }} />
            <input value={p.giocatore || ""} placeholder="giocatore" onChange={(ev) => { p.giocatore = ev.target.value; P.dirty(); }} />
            <input type="color" value={p.colore || "#3a7bd5"} onChange={(ev) => { p.colore = ev.target.value; P.dirty(); }} />
            <input type="number" min={0} list="visteList" value={p.raggio || ""} placeholder="∞" title="vista in caselle, vuoto/0 = illimitata" onChange={(ev) => { p.raggio = +ev.target.value || 0; P.dirty(); }} />
            <button className="sm" title="elimina" onClick={() => P.delPG(p.id)}>✕</button>
          </div>
          <div style={{ fontSize: 12, color: "var(--mut)", margin: "-2px 0 8px" }}>
            {p.img && <img src={p.img} style={{ width: 22, height: 22, borderRadius: "50%", verticalAlign: "middle" }} />}{" "}
            <input type="file" accept="image/*" style={{ fontSize: 11, padding: 2 }} onChange={(ev) => { const [f] = files(ev); if (f) void P.pgImg(p.id, f); }} />
          </div>
        </div>
      ))}
      <button className="sm" onClick={() => P.addPG()}>+ PG</button>

      <h2>Libreria mostri</h2>
      <div className="st" style={{ marginBottom: 6 }}>Token disponibili in sessione con "+ Token" (entrano nascosti). Puoi caricarne tanti insieme.</div>
      {(C.libreria || []).map((x) => (
        <div key={x.id} className="librow">
          <img src={x.img || ""} />
          <input value={x.nome} onChange={(ev) => { x.nome = ev.target.value; P.dirty(); }} />
          <select value={+(x.taglia || 1)} onChange={(ev) => { x.taglia = +ev.target.value; P.dirty(); }}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}×{n}</option>)}
          </select>
          <button className="sm" onClick={() => P.libDel(x.id)}>✕</button>
        </div>
      ))}
      <input type="file" accept="image/*" multiple onChange={(ev) => void P.libAdd(files(ev))} />

      <h2>Atmosfere (audio)</h2>
      <div className="st" style={{ marginBottom: 6 }}>Sottofondi che il DM fa partire su qualunque mappa con 🎶 (taverna, acqua, foresta, combattimento…). Sostituiscono l'audio della mappa finché il DM non torna ad "Audio della mappa". Si sentono solo dalla TV.</div>
      {(C.atmosfere || []).map((a) => {
        const b = e.w.A["atmo:" + a.id]?.audio;
        return (
          <div key={a.id} className="librow" style={{ gridTemplateColumns: "1fr auto auto" }}>
            <input value={a.nome} onChange={(ev) => { a.nome = ev.target.value; P.dirty(); }} />
            <span className="st">{b ? mb(b) : "manca il file"}</span>
            <button className="sm" title="elimina" onClick={() => P.atmoDel(a.id)}>✕</button>
          </div>
        );
      })}
      <input type="file" accept="audio/*" multiple onChange={(ev) => P.atmoAdd(files(ev))} />

      <h2>Mappe</h2>
      {C.mappe.map((m) => {
        const a = e.w.A[m.id];
        return (
          <div key={m.id} className={"mapItem" + (m.id === P.sel ? " sel" : "")} onClick={() => { onTok(null); P.select(m.id); }}>
            <span>{m.nome || "(senza nome)"}</span>
            <span>
              {m.ruoli.tavolo && <span className="tag">TV</span>}
              {m.ruoli.pg && <span className="tag">PG</span>}
              {a?.video && <span className="tag">▶</span>}
              {a?.audio && <span className="tag">♪</span>}
              {m.fog && <span className="tag">fog</span>}
            </span>
          </div>
        );
      })}
      <button className="sm" onClick={() => P.addMap()}>+ Nuova mappa</button>

      {P.map && <MapEditor key={[P.map.id, P.map.ppg, P.map.offX, P.map.offY, P.map.gridType, P.map.pxW].join(":")} />}
    </div>
  );
}

function MapEditor() {
  const e = useWorld();
  const P = e.prep!;
  const m = P.map!;
  const a = e.w.A[m.id] || {};
  const s = P.ms;
  const C = e.w.C;
  const [calN, setCalN0] = useState(P.calN);
  const setCalN = (n: number) => { P.calN = n; setCalN0(n); };
  const [lightHas, setLightHas] = useState(!m.lightAuto && !!a.light);
  const [nt, setNt] = useState({ lib: "", nome: "", col: "#b03030", tag: 1, hid: true });
  const nImg = useRef<HTMLInputElement>(null);
  const lock = !!m.uvtt;
  const noImg = !m.pxW;
  const unitLab = gt(m) === "sq" ? "caselle" : "esagoni (lato-lato)";
  return (
    <div id="ed">
      <h2>Mappa selezionata</h2>
      <input style={{ width: "100%" }} placeholder="Nome mappa" value={m.nome} onChange={(ev) => { m.nome = ev.target.value; P.dirty(); }} />
      <div className="q"><b>Chi la vede?</b>
        <label className="ck"><input type="checkbox" checked disabled /> DM (sempre)</label>
        <label className="ck"><input type="checkbox" checked={!!m.ruoli.tavolo} onChange={(ev) => { m.ruoli.tavolo = ev.target.checked; P.dirty(); }} /> Tavolo (TV)</label>
        <label className="ck"><input type="checkbox" checked={!!m.ruoli.pg} onChange={(ev) => { m.ruoli.pg = ev.target.checked; P.dirty(); }} /> Giocatori (telefoni)</label>
      </div>
      <div className="q"><b>1 · File della mappa</b>
        <input type="file" accept="image/*,.uvtt,.dd2vtt,.json" onChange={(ev) => { const [f] = files(ev); if (f) void P.loadFull(f); }} />
        <div className="st">{a.full ? `Caricata: ${m.src || ""} (${mb(a.full)})` : "Immagine (jpg, png, webp) oppure .uvtt / .dd2vtt con immagine"}</div>
      </div>
      <div className="q"><b>2 · Griglia e dimensioni (ci si muove a caselle)</b>
        <div className="g2">
          <div><label>Tipo di griglia</label><select value={gt(m)} disabled={lock || noImg} onChange={(ev) => P.setGridType(ev.target.value as GridType)}>
            <option value="sq">Quadrata</option><option value="hexP">Esagoni (punta in alto)</option><option value="hexF">Esagoni (lato in alto)</option></select></div>
          <div><label>Caselle tra i 2 clic</label><input type="number" min={1} step={1} value={calN} disabled={lock || noImg} onChange={(ev) => setCalN(+ev.target.value)} /></div>
        </div>
        <button className="sm" style={{ margin: "6px 0" }} disabled={lock || noImg} onClick={() => P.toggleCalib(calN)}>{P.calib ? "✕ Annulla calibrazione" : "🎯 Calibra con 2 clic sulla mappa"}</button>
        <div className="st">Quadrata: clic su un incrocio della griglia, poi su un altro incrocio N caselle più in là (in orizzontale). Esagoni: clic al centro di un esagono, poi al centro di quello N esagoni più in là, in linea retta (punta in alto: in orizzontale; lato in alto: in verticale).</div>
        <div className="g2">
          <div><label>Pixel per casella</label><input type="number" step={0.01} min={5} defaultValue={m.ppg || ""} disabled={lock || noImg} onBlur={(ev) => P.setPpg(+ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && P.setPpg(+(ev.target as HTMLInputElement).value)} /></div>
          <div><label>oppure caselle in larghezza</label><input type="number" step={0.5} min={1} defaultValue={m.ppg && m.pxW ? +((m.pxW - (m.offX || 0)) / m.ppg).toFixed(2) : ""} disabled={lock || noImg} onBlur={(ev) => P.setCols(+ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && P.setCols(+(ev.target as HTMLInputElement).value)} /></div>
          <div><label>Sposta griglia → (px)</label><input type="number" step={1} defaultValue={m.offX || 0} disabled={lock || noImg} onBlur={(ev) => P.setOff("x", +ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && P.setOff("x", +(ev.target as HTMLInputElement).value)} /></div>
          <div><label>Sposta griglia ↓ (px)</label><input type="number" step={1} defaultValue={m.offY || 0} disabled={lock || noImg} onBlur={(ev) => P.setOff("y", +ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && P.setOff("y", +(ev.target as HTMLInputElement).value)} /></div>
        </div>
        <div className="st" style={{ fontSize: 14, color: "var(--fg)" }}>
          {m.w ? `→ ${fmt(m.w)} × ${fmt(m.h)} ${unitLab} (${fmt(m.w * 1.5)} × ${fmt(m.h * 1.5)} m)` + (lock ? " — dal file .uvtt, già allineata ai muri" : "") : "Carica prima la mappa"}
        </div>
        <div className="st">Controlla sulla mappa: la griglia gialla deve combaciare con quella disegnata.</div>
        <label className="ck"><input type="checkbox" checked={!!m.grid} onChange={(ev) => { m.grid = ev.target.checked; P.dirty(); }} /> Griglia visibile di partenza su DM, tavolo e giocatori (in sessione si cambia con #)</label>
      </div>
      <div className="q"><b>3 · È animata?</b>
        <label className="ck"><input type="checkbox" checked={!!m.anim} onChange={(ev) => P.setAnim(ev.target.checked)} /> Sì, ha un video (solo per il tavolo)</label>
        {m.anim && <div>
          <input type="file" accept="video/*" onChange={(ev) => { const [f] = files(ev); if (f) P.setVideo(f); }} />
          <div className="st">{a.video ? `Video: ${mb(a.video)}` + (a.video.size > 40e6 ? " — pesante per la Fire Stick, meglio sotto i 30 MB" : "") : "Consigliato mp4 1080p, sotto i 30 MB"}</div>
        </div>}
        <div style={{ marginTop: 8 }}>Audio d'ambiente (facoltativo, solo dal tavolo): <input type="file" accept="audio/*" onChange={(ev) => { const [f] = files(ev); if (f) P.setAudio(f); }} /></div>
        <div className="st">{a.audio ? `Audio: ${mb(a.audio)}` : "Se il video ha già il suo audio non serve. Se ci sono entrambi, si sente questo."}</div>
        {a.audio && <button className="sm" onClick={() => P.setAudio(null)}>Togli audio</button>}
      </div>
      <div className="q"><b>4 · Ha una versione light per smartphone?</b>
        <label className="ck"><input type="checkbox" checked={lightHas} onChange={(ev) => setLightHas(ev.target.checked)} /> Sì, la carico io</label>
        {lightHas && <div><input type="file" accept="image/*" onChange={(ev) => { const [f] = files(ev); if (f) void P.setLight(f); }} /></div>}
        <div className="st">{a.light ? (m.lightAuto ? `Creata automaticamente (${mb(a.light)})` : `Caricata (${mb(a.light)})`) : "Se no, la creo io automaticamente dall'immagine"}</div>
      </div>
      <div className="q"><b>5 · Fog of war?</b>
        <label className="ck"><input type="checkbox" checked={!!m.fog} onChange={(ev) => P.setFog(ev.target.checked)} /> Sì</label>
        {m.fog && <div>
          <div className="st">Muri: {(m.walls || []).length} segmenti, {(m.doors || []).length} porte{(m.walls || []).length ? "" : " — senza muri la visione è solo il raggio dei PG"}</div>
          <div style={{ marginTop: 4 }}>Muri da un altro .uvtt (solo muri): <input type="file" accept=".uvtt,.dd2vtt,.json" onChange={(ev) => { const [f] = files(ev); if (f) void P.loadWalls(f); }} /></div>
          <label className="ck" style={{ marginTop: 6 }}><input type="checkbox" checked={!!m.buio} onChange={(ev) => P.setBuio(ev.target.checked)} /> Buio (notte/interni): si vede solo con scurovisione, torce e fuochi <span className="st">{(m.luci || []).length ? `· ${m.luci!.length} luci (tocca per accendere/spegnere)` : ""}</span></label>
          <div style={{ marginTop: 8, fontSize: 13 }}>Visione dei PG su questa mappa (vuoto = quella del PG, 0 = illimitata):</div>
          {C.pg.map((p) => (
            <div key={p.id} className="tline">
              <span className="dot" style={{ background: p.colore }} /><span className="n">{p.nome || "PG"}</span>
              <input type="number" min={0} style={{ width: 80 }} placeholder={String(p.raggio || 0)} defaultValue={m.raggi && m.raggi[p.id] != null ? m.raggi[p.id] : ""} onChange={(ev) => P.setRaggio(p.id, ev.target.value)} />
            </div>
          ))}
        </div>}
      </div>
      <div className="q"><b>6 · Token già piazzati</b>
        <div className="row" style={{ justifyContent: "flex-start", marginBottom: 6 }}><button className="sm" onClick={() => P.party()}>Posiziona i PG</button></div>
        <div className="g2">
          <div style={{ gridColumn: "1/3" }}><label>Dalla libreria (facoltativo)</label>
            <select value={nt.lib} onChange={(ev) => setNt({ ...nt, lib: ev.target.value })}>
              <option value="">— nessuno —</option>
              {(C.libreria || []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select></div>
          <div><label>Nome PNG / mostro</label><input value={nt.nome} onChange={(ev) => setNt({ ...nt, nome: ev.target.value })} /></div>
          <div><label>Colore</label><input type="color" value={nt.col} onChange={(ev) => setNt({ ...nt, col: ev.target.value })} /></div>
          <div><label>Taglia</label><select value={nt.tag} onChange={(ev) => setNt({ ...nt, tag: +ev.target.value })}>
            <option value={1}>1 quadretto</option><option value={2}>2×2</option><option value={3}>3×3</option><option value={4}>4×4</option></select></div>
          <div><label>Immagine (facoltativa)</label><input ref={nImg} type="file" accept="image/*" /></div>
        </div>
        <label className="ck"><input type="checkbox" checked={nt.hid} onChange={(ev) => setNt({ ...nt, hid: ev.target.checked })} /> Nascosto finché non lo rivelo</label>
        <button className="sm" onClick={() => {
          void P.addToken({ lib: nt.lib, nome: nt.nome, colore: nt.col, taglia: nt.tag, hidden: nt.hid, img: nImg.current?.files?.[0] || null });
          setNt({ ...nt, nome: "" }); if (nImg.current) nImg.current.value = "";
        }}>+ Aggiungi al centro</button>
        <div style={{ marginTop: 8 }}>
          {(s?.tokens || []).map((t) => {
            const p = tp(C, t);
            return (
              <div key={t.id} className="tline">
                <span className="dot" style={{ background: p.colore }} />
                <span className="n">{p.nome}{t.kind === "pg" && <> <span className="tag">PG</span></>}{t.hidden && <> <span className="tag">nascosto</span></>}</span>
                {t.kind !== "pg" && <button className="sm" onClick={() => P.tokEdit(t.id, { hidden: !t.hidden })}>{t.hidden ? "Rivela" : "Nascondi"}</button>}
                <button className="sm" onClick={() => P.tokDel(t.id)}>✕</button>
              </div>
            );
          })}
        </div>
        <div className="st">Sulla mappa: trascina i token; clic su una porta = aperta/chiusa all'inizio.</div>
      </div>
      <button className="sm" style={{ marginTop: 14, borderColor: "#a33" }} onClick={() => P.delMap()}>Elimina mappa</button>
    </div>
  );
}
