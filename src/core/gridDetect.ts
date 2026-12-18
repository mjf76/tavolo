// Lettura automatica della griglia disegnata: 1) dal nome del file ("32x18"), 2) dalle linee (autocorrelazione).
// Parte pura: lavora sui livelli di grigio già ridotti (lato max 1600 px).

export interface GridGuess { ppg: number; offX: number; offY: number; src: string }

export function gridFromName(name: string, W0: number, H0: number): GridGuess | null {
  const mm = String(name || "").match(/(\d{1,3})\s*[x×]\s*(\d{1,3})/i);
  if (!mm) return null;
  const c = +mm[1], r = +mm[2], p1 = W0 / c, p2 = H0 / r;
  if (c >= 4 && r >= 4 && Math.abs(p1 - p2) / p1 < 0.03)
    return { ppg: (p1 + p2) / 2, offX: 0, offY: 0, src: " nome del file (" + c + "×" + r + ")" };
  return null;
}

/** g: livelli di grigio W×H dell'immagine ridotta di un fattore k */
export function gridFromGray(g: Float32Array, W: number, H: number, k: number): GridGuess | null {
  const X = new Float32Array(W), Y = new Float32Array(H);
  for (let y = 1; y < H; y++)
    for (let x = 1; x < W; x++) {
      const v = g[y * W + x];
      X[x] += Math.abs(v - g[y * W + x - 1]);
      Y[y] += Math.abs(v - g[(y - 1) * W + x]);
    }
  const hp = (a: Float32Array) => {
    const n = a.length, o = new Float32Array(n), r = 8;
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { s += a[j]; c++; }
      o[i] = Math.max(0, a[i] - s / c);
    }
    return o;
  };
  const PX = hp(X), PY = hp(Y);
  const ac = (a: Float32Array, P: number) => {
    let s = 0, e = 0;
    for (let i = 0; i + P < a.length; i++) { s += a[i] * a[i + P]; e += a[i] * a[i]; }
    return e ? s / e : 0;
  };
  const best = (a: Float32Array) => {
    const mx = Math.min(260, Math.floor(a.length / 3));
    const sc: number[] = [];
    let top = 0;
    for (let P = 12; P <= mx; P++) { const v = ac(a, P); sc[P] = v; if (v > top) top = v; }
    if (top < 0.2) return null;
    for (let P = 12; P <= mx; P++)
      if (sc[P] >= 0.85 * top && sc[P] >= sc[P - 1] && sc[P] >= (sc[P + 1] || 0)) return { P, v: sc[P] };
    return null;
  };
  const bx = best(PX), by = best(PY);
  if (!bx || !by || Math.abs(bx.P - by.P) / bx.P > 0.05) return null;
  const comb = (a: Float32Array, P: number): [number, number] => {
    let bs = -1, bp = 0;
    for (let ph = 0; ph < P; ph += 0.5) {
      let s = 0;
      for (let x = ph; x < a.length - 1; x += P) { const i = Math.floor(x), f = x - i; s += a[i] * (1 - f) + a[i + 1] * f; }
      if (s > bs) { bs = s; bp = ph; }
    }
    return [bs, bp];
  };
  let bestP = (bx.P + by.P) / 2, bs = -1, phx = 0, phy = 0;
  for (let P = bestP - 1.5; P <= bestP + 1.5; P += 0.05) {
    const [sx, px] = comb(PX, P), [sy, py] = comb(PY, P);
    if (sx + sy > bs) { bs = sx + sy; bestP = P; phx = px; phy = py; }
  }
  const ppg = bestP / k;
  return { ppg, offX: (phx / k) % ppg, offY: (phy / k) % ppg, src: "le linee della mappa" };
}
