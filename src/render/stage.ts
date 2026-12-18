// Canvas della mappa: disegno (draw/drawTok/drawGrid) e input (trascina, pizzica, rotella), dal VTT originale.
import { blocked } from "../core/geometry.ts";
import { gridDist, gt, hexCentersOf, hexPathPts, HS, snap } from "../core/grid.ts";
import { raggio, tp } from "../core/tokens.ts";
import type { Token } from "../core/types.ts";
import { fmt } from "../core/util.ts";
import type { MapState, World } from "../session/world.ts";
import type { CanvasFog } from "./fog.ts";

const MARK: Record<string, string> = { r: "#ff3b30", g: "#34c759", y: "#ffd60a" };

export interface StageHooks {
  /** tocco su un token (DM e preparazione) */
  tapToken?(s: MapState, t: Token): void;
  tapDoor?(s: MapState, i: number): void;
  tapLuce?(s: MapState, i: number): void;
  /** token rilasciato in (nx, ny), partito da (ox, oy) */
  drop?(s: MapState, t: Token, nx: number, ny: number, ox: number, oy: number): void;
  dragStart?(t: Token): void;
  dragEnd?(): void;
  /** clic di calibrazione, in pixel dell'immagine */
  calib?(s: MapState, px: number, py: number): boolean;
  toast?(m: string): void;
}

interface Drag { t: Token; ox: number; oy: number; dx: number; dy: number }

export class Stage {
  cv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: World;
  fog: CanvasFog;
  hooks: StageHooks = {};
  cam = { s: 30, x: 0, y: 0 };
  myPG: string | null = null;
  playerZoom = 13;
  /** griglia visibile in sessione (per la preparazione è sempre visibile, gialla) */
  gridVisible: () => boolean = () => true;
  /** spazio in basso occupato dalla barra del DM */
  bottomPad = 0;
  private ptrs = new Map<number, { x: number; y: number }>();
  private drag: Drag | null = null;
  private pan: { sx: number; sy: number; cx: number; cy: number; w: { x: number; y: number } } | null = null;
  private pinch: { d: number; s: number; mx: number; my: number; cx: number; cy: number } | null = null;
  private down: { x: number; y: number; moved: boolean } | null = null;
  private icache: Record<string, HTMLImageElement> = {};
  private raf = 0;
  private stopped = false;

  constructor(cv: HTMLCanvasElement, w: World, fog: CanvasFog) {
    this.cv = cv; this.w = w; this.fog = fog;
    this.ctx = cv.getContext("2d")!;
    this.bind();
  }
  get role() { return this.w.role; }
  get gm() { return this.role === "dm" || this.role === "prep"; }

  start(): void { this.resize(); this.loop(); }
  stop(): void { this.stopped = true; cancelAnimationFrame(this.raf); }

  resize(): void {
    const d = devicePixelRatio || 1;
    this.cv.width = this.cv.clientWidth * d;
    this.cv.height = this.cv.clientHeight * d;
    this.w.dirty = true;
  }
  /** tutta la mappa sullo schermo */
  fit(): void {
    const s = this.w.curMS;
    if (!s) return;
    const W = this.cv.clientWidth, H = this.cv.clientHeight, mh = H - this.bottomPad;
    this.cam.s = Math.min(W / s.m.w, mh / s.m.h);
    this.cam.x = (W - s.m.w * this.cam.s) / 2;
    this.cam.y = (mh - s.m.h * this.cam.s) / 2;
    this.w.dirty = true;
  }
  toW(cx: number, cy: number) {
    const r = this.cv.getBoundingClientRect();
    return { x: (cx - r.left - this.cam.x) / this.cam.s, y: (cy - r.top - this.cam.y) / this.cam.s };
  }
  /** centro della vista, dentro la mappa */
  viewCenter(s: MapState): [number, number] {
    const r = this.cv.getBoundingClientRect();
    const w = this.toW(r.left + this.cv.clientWidth / 2, r.top + this.cv.clientHeight / 2);
    return [Math.min(Math.max(w.x, 0.5), s.m.w - 0.5), Math.min(Math.max(w.y, 0.5), s.m.h - 0.5)];
  }

  private timg(u?: string | null): HTMLImageElement | null {
    if (!u) return null;
    if (!this.icache[u]) {
      const im = new Image();
      im.onload = () => { this.w.dirty = true; };
      im.src = u;
      this.icache[u] = im;
    }
    return this.icache[u].complete ? this.icache[u] : null;
  }

  // ---------------- disegno ----------------
  private loop = (): void => {
    if (this.stopped) return;
    this.raf = requestAnimationFrame(this.loop);
    this.draw();
  };

  draw(): void {
    const { ctx, cv, cam, w } = this;
    const s = w.curMS;
    const vid = !!(s && this.role === "tavolo" && s.video && s.video.readyState >= 2);
    if (!w.dirty && !vid) return;
    w.dirty = false;
    const d = devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, cv.width, cv.height);
    if (!s) {
      ctx.fillStyle = "#777"; ctx.font = 16 * d + "px system-ui"; ctx.textAlign = "center";
      ctx.fillText(this.role === "prep" ? "Crea o seleziona una mappa" : "In attesa del DM…", cv.width / 2, cv.height / 2);
      return;
    }
    if (this.role === "pg") {
      const t = s.tokens.find((t) => t.kind === "pg" && t.pg === this.myPG);
      if (t && !this.drag) {
        cam.s = Math.min(cv.clientWidth, cv.clientHeight) / this.playerZoom;
        cam.x = cv.clientWidth / 2 - t.x * cam.s;
        cam.y = cv.clientHeight / 2 - t.y * cam.s;
      } else if (!t && !this.drag) {
        const k = Math.min(cv.clientWidth / s.m.w, cv.clientHeight / s.m.h);
        cam.s = k; cam.x = (cv.clientWidth - s.m.w * k) / 2; cam.y = (cv.clientHeight - s.m.h * k) / 2;
      }
    }
    ctx.setTransform(d * cam.s, 0, 0, d * cam.s, d * cam.x, d * cam.y);
    const W = s.m.w, H = s.m.h;
    const bg = vid ? s.video : s.img;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    if (bg) {
      const k = s.m.ppg || 1, ox = (s.m.offX || 0) / k, oy = (s.m.offY || 0) / k;
      if (s.m.pxW) ctx.drawImage(bg, -ox, -oy, s.m.pxW / k, (s.m.pxH as number) / k);
      else ctx.drawImage(bg, 0, 0, W, H);
    } else { ctx.fillStyle = "#222"; ctx.fillRect(0, 0, W, H); }
    if (this.role === "prep" || this.gridVisible()) this.drawGrid(s, this.role === "prep");
    ctx.restore();
    if (this.role === "prep" && s.m.fog) {
      ctx.strokeStyle = "#29d3ff"; ctx.lineWidth = 0.08; ctx.beginPath();
      (s.m.walls || []).forEach((g) => { ctx.moveTo(g[0], g[1]); ctx.lineTo(g[2], g[3]); });
      ctx.stroke();
    }
    const comp = s.m.fog && this.role !== "prep" ? this.fog.comp(s) : null;
    if (comp) { ctx.globalAlpha = this.role === "dm" ? 0.55 : 1; ctx.drawImage(comp, 0, 0, W, H); ctx.globalAlpha = 1; }
    if ((this.role === "tavolo" || this.role === "pg") && s.m.fog) {
      // porte chiuse visibili sul tavolo, solo se esplorate da almeno un lato
      ctx.lineWidth = 0.14; ctx.lineCap = "round"; ctx.strokeStyle = "#e03030";
      (s.m.doors || []).forEach((dd, i) => {
        if (!s.doors[i] || dd.secret) return;
        const mx = (dd.a[0] + dd.b[0]) / 2, my = (dd.a[1] + dd.b[1]) / 2, dx = dd.b[0] - dd.a[0], dy = dd.b[1] - dd.a[1];
        const L = Math.hypot(dx, dy) || 1, nx = -dy / L * 0.35, ny = dx / L * 0.35;
        if (!this.fog.isExp(s, mx + nx, my + ny) && !this.fog.isExp(s, mx - nx, my - ny)) return;
        ctx.beginPath(); ctx.moveTo(dd.a[0], dd.a[1]); ctx.lineTo(dd.b[0], dd.b[1]); ctx.stroke();
      });
    }
    if (this.gm) {
      (s.m.luci || []).forEach((l, i) => {
        const on = this.role === "prep" ? l.on !== false : s.luci[i];
        if (on) {
          ctx.setLineDash([0.2, 0.15]); ctx.lineWidth = 0.04; ctx.strokeStyle = "rgba(255,170,40,.6)";
          ctx.beginPath(); ctx.arc(l.x, l.y, l.r, 0, 7); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.fillStyle = on ? "#ff9a1f" : "#666"; ctx.strokeStyle = on ? "#ffe08a" : "#999"; ctx.lineWidth = 0.05;
        ctx.beginPath(); ctx.arc(l.x, l.y, 0.2, 0, 7); ctx.fill(); ctx.stroke();
      });
      ctx.lineWidth = 0.12; ctx.lineCap = "round";
      (s.m.doors || []).forEach((dd, i) => {
        ctx.strokeStyle = dd.secret ? (s.doors[i] ? "#b040e0" : "#40d070") : s.doors[i] ? "#e04040" : "#40d070";
        ctx.beginPath(); ctx.moveTo(dd.a[0], dd.a[1]); ctx.lineTo(dd.b[0], dd.b[1]); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath(); ctx.arc((dd.a[0] + dd.b[0]) / 2, (dd.a[1] + dd.b[1]) / 2, 0.18, 0, 7); ctx.fill();
      });
    }
    if (this.role === "prep") {
      ctx.setLineDash([0.25, 0.18]); ctx.lineWidth = 0.06;
      s.tokens.forEach((t) => {
        if (t.kind !== "pg") return;
        const r = raggio(w.C, s.m, t);
        if (!(r > 0)) return;
        ctx.strokeStyle = tp(w.C, t).colore; ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 7); ctx.stroke();
      });
      ctx.setLineDash([]);
    }
    for (const t of s.tokens) {
      const ok = this.gm || (!t.hidden && (t.kind === "pg" || this.fog.isVis(s, t.x, t.y)));
      if (ok) this.drawTok(t, this.gm && (!!t.hidden || (t.kind !== "pg" && s.m.fog && this.role === "dm" && !this.fog.isVis(s, t.x, t.y))));
    }
    if (s.tokens.some((t) => t.marks && t.marks.length)) w.dirty = true; // segni animati
    if (this.drag && this.down && this.down.moved) {
      const t = this.drag.t, tg = tp(w.C, t).taglia, [nx, ny] = snap(s.m, t.x, t.y, tg);
      const q = gridDist(s.m, this.drag.ox, this.drag.oy, nx, ny);
      ctx.strokeStyle = "rgba(255,216,74,.9)"; ctx.lineWidth = 0.06; ctx.setLineDash([0.15, 0.1]);
      ctx.beginPath(); ctx.moveTo(this.drag.ox, this.drag.oy); ctx.lineTo(nx, ny); ctx.stroke(); ctx.setLineDash([]);
      if (gt(s.m) === "sq") ctx.strokeRect(nx - tg / 2, ny - tg / 2, tg, tg);
      else { ctx.beginPath(); this.hexPath(s, nx, ny, HS); ctx.stroke(); }
      const lab = q + (gt(s.m) === "sq" ? " q" : " es") + " · " + fmt(q * 1.5) + " m";
      ctx.font = "600 0.4px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const tw = ctx.measureText(lab).width + 0.3, ly = t.y - tg * 0.45 - 0.45;
      ctx.fillStyle = "#000d"; ctx.fillRect(t.x - tw / 2, ly - 0.25, tw, 0.5);
      ctx.fillStyle = "#ffd84a"; ctx.fillText(lab, t.x, ly);
    }
  }

  private hexPath(s: MapState, cx: number, cy: number, rad: number): void {
    hexPathPts(s.m, cx, cy, rad).forEach(([px, py], i) => (i ? this.ctx.lineTo(px, py) : this.ctx.moveTo(px, py)));
    this.ctx.closePath();
  }

  private drawGrid(s: MapState, prep: boolean): void {
    const { ctx } = this, m = s.m, W = m.w, H = m.h;
    ctx.beginPath();
    if (gt(m) === "sq") {
      for (let x = 0; x <= W + 1e-6; x++) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
      for (let y = 0; y <= H + 1e-6; y++) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    } else {
      for (const [cx, cy] of hexCentersOf(m)) this.hexPath(s, cx, cy, HS);
    }
    if (prep) { ctx.strokeStyle = "rgba(255,215,0,.8)"; ctx.lineWidth = 0.03; ctx.stroke(); }
    else {
      ctx.strokeStyle = "rgba(0,0,0,.4)"; ctx.lineWidth = 0.05; ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 0.02; ctx.stroke();
    }
  }

  private drawTok(t: Token, ghost: boolean): void {
    const { ctx } = this;
    const p = tp(this.w.C, t), r = p.taglia * 0.47, im = this.timg(p.img);
    (t.marks || []).forEach((k, i) => {
      const ph = performance.now() / 450 + i, rr = r + 0.13 + i * 0.13 + 0.03 * Math.sin(ph);
      ctx.globalAlpha = (ghost ? 0.5 : 1) * (0.65 + 0.35 * Math.sin(ph));
      ctx.strokeStyle = MARK[k]; ctx.lineWidth = 0.1; ctx.beginPath(); ctx.arc(t.x, t.y, rr, 0, 7); ctx.stroke();
    });
    ctx.globalAlpha = ghost ? 0.55 : 1;
    ctx.save();
    ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 7); ctx.fillStyle = p.colore; ctx.fill();
    if (im) { ctx.clip(); ctx.drawImage(im, t.x - r, t.y - r, 2 * r, 2 * r); }
    ctx.restore();
    ctx.lineWidth = t.kind === "pg" ? 0.06 : 0.04; ctx.strokeStyle = p.colore;
    ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 7); ctx.stroke();
    if (t.torcia) {
      ctx.fillStyle = "#ff9a1f"; ctx.strokeStyle = "#000"; ctx.lineWidth = 0.03;
      ctx.beginPath(); ctx.arc(t.x + r * 0.72, t.y - r * 0.72, 0.11, 0, 7); ctx.fill(); ctx.stroke();
    }
    if (t.hidden) {
      ctx.setLineDash([0.12, 0.1]); ctx.strokeStyle = "#fff";
      ctx.beginPath(); ctx.arc(t.x, t.y, r + 0.08, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    if (!im) {
      ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "600 " + r * 0.8 + "px system-ui";
      const ws = String(p.nome).trim().split(/\s+/);
      ctx.fillText((ws.length > 1 ? ws[0][0] + ws[1][0] : String(p.nome).slice(0, 2)).toUpperCase(), t.x, t.y + 0.02);
    }
    if (this.cam.s * p.taglia > 26) {
      ctx.font = "0.26px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const tw = ctx.measureText(p.nome).width + 0.16;
      ctx.fillStyle = "#000b"; ctx.fillRect(t.x - tw / 2, t.y + r + 0.04, tw, 0.32);
      ctx.fillStyle = "#fff"; ctx.fillText(p.nome, t.x, t.y + r + 0.21);
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- input ----------------
  private hitTok(s: MapState, p: { x: number; y: number }): Token | null {
    for (let i = s.tokens.length - 1; i >= 0; i--) {
      const t = s.tokens[i], r = tp(this.w.C, t).taglia * 0.5;
      if ((p.x - t.x) ** 2 + (p.y - t.y) ** 2 <= r * r) {
        if (this.role === "pg" && !(t.kind === "pg" && t.pg === this.myPG)) continue;
        return t;
      }
    }
    return null;
  }
  private nearest<T>(arr: T[] | undefined, p: { x: number; y: number }, at: (x: T) => [number, number], lim: number): number {
    let best = -1, bd = lim;
    (arr || []).forEach((x, i) => { const [ax, ay] = at(x); const dd = Math.hypot(p.x - ax, p.y - ay); if (dd < bd) { bd = dd; best = i; } });
    return best;
  }

  private bind(): void {
    const cv = this.cv;
    cv.addEventListener("pointerdown", (e) => {
      const s = this.w.curMS;
      if (!s || this.role === "tavolo") return;
      cv.setPointerCapture(e.pointerId);
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.ptrs.size === 2 && this.role !== "pg") {
        this.drag = null; this.pan = null;
        const [a, b] = [...this.ptrs.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.cam.s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, cx: this.cam.x, cy: this.cam.y };
        return;
      }
      const p = this.toW(e.clientX, e.clientY);
      if (this.role === "prep" && this.hooks.calib) {
        const m = s.m;
        if (this.hooks.calib(s, p.x * (m.ppg || 1) + (m.offX || 0), p.y * (m.ppg || 1) + (m.offY || 0))) { this.ptrs.delete(e.pointerId); return; }
      }
      this.down = { x: e.clientX, y: e.clientY, moved: false };
      const t = this.hitTok(s, p);
      if (t) { this.drag = { t, ox: t.x, oy: t.y, dx: p.x - t.x, dy: p.y - t.y }; this.hooks.dragStart?.(t); return; }
      if (this.role !== "pg") this.pan = { sx: e.clientX, sy: e.clientY, cx: this.cam.x, cy: this.cam.y, w: p };
    });
    cv.addEventListener("pointermove", (e) => {
      if (!this.ptrs.has(e.pointerId)) return;
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6) this.down.moved = true;
      const cam = this.cam;
      if (this.pinch && this.ptrs.size === 2) {
        const [a, b] = [...this.ptrs.values()];
        const ns = Math.min(400, Math.max(3, this.pinch.s * Math.hypot(a.x - b.x, a.y - b.y) / this.pinch.d));
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        cam.x = mx - (this.pinch.mx - this.pinch.cx) * ns / this.pinch.s;
        cam.y = my - (this.pinch.my - this.pinch.cy) * ns / this.pinch.s;
        cam.s = ns; this.w.dirty = true; return;
      }
      if (this.drag && this.down && this.down.moved) {
        const p = this.toW(e.clientX, e.clientY);
        this.drag.t.x = p.x - this.drag.dx; this.drag.t.y = p.y - this.drag.dy; this.w.dirty = true; return;
      }
      if (this.pan && this.down && this.down.moved) { cam.x = this.pan.cx + e.clientX - this.pan.sx; cam.y = this.pan.cy + e.clientY - this.pan.sy; this.w.dirty = true; }
    });
    const end = (e: PointerEvent) => {
      this.ptrs.delete(e.pointerId);
      if (this.pinch) { if (this.ptrs.size < 2) this.pinch = null; this.down = null; return; }
      const s = this.w.curMS;
      const tap = !!this.down && !this.down.moved;
      this.down = null;
      if (this.drag && s) {
        const d = this.drag;
        this.drag = null;
        this.hooks.dragEnd?.();
        if (tap) { d.t.x = d.ox; d.t.y = d.oy; if (this.gm) this.hooks.tapToken?.(s, d.t); this.w.dirty = true; return; }
        const [nx, ny] = snap(s.m, d.t.x, d.t.y, tp(this.w.C, d.t).taglia);
        if (this.role === "pg" && blocked(this.w.segs(s), d.ox, d.oy, nx, ny)) {
          d.t.x = d.ox; d.t.y = d.oy; this.hooks.toast?.("C'è un muro"); navigator.vibrate?.(80); this.w.dirty = true; return;
        }
        d.t.x = nx; d.t.y = ny; this.w.dirty = true;
        this.hooks.drop?.(s, d.t, nx, ny, d.ox, d.oy);
        return;
      }
      if (this.pan && s) {
        const p = this.pan;
        this.pan = null;
        if (tap && this.gm) {
          const li = this.nearest(s.m.luci, p.w, (l) => [l.x, l.y], 0.4);
          if (li >= 0) { this.hooks.tapLuce?.(s, li); return; }
          const di = this.nearest(s.m.doors, p.w, (dd) => [(dd.a[0] + dd.b[0]) / 2, (dd.a[1] + dd.b[1]) / 2], 0.45);
          if (di >= 0) this.hooks.tapDoor?.(s, di);
        }
      }
    };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    cv.addEventListener("wheel", (e) => {
      if (!this.gm) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, cam = this.cam;
      const ns = Math.min(400, Math.max(3, cam.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      cam.x = mx - (mx - cam.x) * ns / cam.s; cam.y = my - (my - cam.y) * ns / cam.s; cam.s = ns; this.w.dirty = true;
    }, { passive: false });
  }
}
