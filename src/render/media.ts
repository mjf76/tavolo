// Immagini, video e audio nel browser.
import { gridFromGray, gridFromName, type GridGuess } from "../core/gridDetect.ts";
import type { MediaPort } from "../session/client.ts";

export function imgFromBlob(b: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(b);
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = u;
  });
}

export function scaleBlob(im: HTMLImageElement, maxSide: number, q: number): Promise<Blob> {
  const k = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(im.naturalWidth * k);
  c.height = Math.round(im.naturalHeight * k);
  c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob((b) => r(b as Blob), "image/jpeg", q));
}

export async function smallDataURL(file: Blob, side = 160): Promise<string> {
  const im = await imgFromBlob(file);
  const b = await scaleBlob(im, side, 0.85);
  return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result as string); f.readAsDataURL(b); });
}

export async function detectGrid(im: HTMLImageElement, name: string): Promise<GridGuess | null> {
  const W0 = im.naturalWidth, H0 = im.naturalHeight;
  const byName = gridFromName(name, W0, H0);
  if (byName) return byName;
  const k = Math.min(1, 1600 / Math.max(W0, H0)), W = Math.round(W0 * k), H = Math.round(H0 * k);
  const cv2 = document.createElement("canvas");
  cv2.width = W; cv2.height = H;
  const c2 = cv2.getContext("2d", { willReadFrequently: true })!;
  c2.drawImage(im, 0, 0, W, H);
  const d = c2.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2];
  return gridFromGray(g, W, H, k);
}

export const browserMedia: MediaPort = {
  image: imgFromBlob,
  video(b) {
    const v = document.createElement("video");
    v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
    v.src = URL.createObjectURL(b);
    return v;
  },
  audio(b) { return new Audio(URL.createObjectURL(b)); },
};
