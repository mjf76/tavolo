// Scheda del singolo token (DM in sessione e preparazione): segni, torcia, mostra/nascondi, duplica, elimina.
import type { Mark, Token } from "../core/types.ts";
import { tp } from "../core/tokens.ts";
import { useWorld } from "./engine.ts";

export interface TokSel { map: string; id: string }

export function TokenSheet({ sel, close }: { sel: TokSel; close: () => void }) {
  const e = useWorld();
  const s = e.w.ms(sel.map);
  const t = s?.tokens.find((x) => x.id === sel.id);
  if (!s || !t) return null;
  const p = tp(e.w.C, t);
  const edit = (patch: Partial<Token>) => {
    if (e.role === "prep") e.prep?.tokEdit(t.id, patch);
    else e.host?.tokEdit(s.id, t.id, patch);
  };
  const act = (fn: () => void) => () => { fn(); close(); };
  const marks = t.marks || [];
  const toggleMark = (k: Mark) => {
    const cur = new Set(marks);
    if (cur.has(k)) cur.delete(k); else cur.add(k);
    edit({ marks: (["r", "g", "y"] as Mark[]).filter((x) => cur.has(x)) });
  };
  return (
    <div id="shOne" className="sheet">
      <button className="x sm" onClick={close}>✕</button>
      <h3>{p.nome}</h3>
      <div className="row" style={{ justifyContent: "flex-start" }}>
        <div style={{ display: "flex", gap: 8, width: "100%", marginBottom: 8, alignItems: "center" }}>
          <span style={{ fontSize: 13, color: "var(--mut)" }}>Segno:</span>
          {([["r", "🔴 Rosso"], ["g", "🟢 Verde"], ["y", "🟡 Giallo"]] as [Mark, string][]).map(([k, lab]) => (
            <button key={k} className={marks.includes(k) ? "pri" : ""} onClick={() => toggleMark(k)}>{lab}</button>
          ))}
        </div>
        {t.kind === "pg" && <button onClick={act(() => edit({ torcia: !t.torcia }))}>{t.torcia ? "Spegni torcia" : "🔥 Dai torcia"}</button>}
        {t.kind !== "pg" && <button onClick={act(() => edit({ hidden: !t.hidden }))}>{t.hidden ? "Mostra ai giocatori" : "Nascondi"}</button>}
        {t.kind !== "pg" && <button onClick={act(() => (e.role === "prep" ? e.prep?.tokDup(t.id) : e.host?.tokDup(s.id, t.id)))}>Duplica</button>}
        {marks.length > 0 && <button onClick={act(() => edit({ marks: [] }))}>Togli segni</button>}
        <button onClick={act(() => (e.role === "prep" ? e.prep?.tokDel(t.id) : e.host?.tokDel(s.id, t.id)))}>Elimina</button>
      </div>
    </div>
  );
}
