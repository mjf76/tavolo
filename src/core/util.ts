export const uid = (): string => Math.random().toString(36).slice(2, 10);
export const rnd4 = (): string => String(1000 + Math.floor(Math.random() * 9000));
export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
/** numero con una cifra decimale e virgola italiana */
export const fmt = (v: number | string): string => String(+(+v).toFixed(1)).replace(".", ",");
/** modulo sempre positivo */
export const md = (v: number, p: number): number => ((v % p) + p) % p;
export const mb = (b?: Blob | null): string => (b ? (b.size / 1048576).toFixed(1) + " MB" : "");

export function lsGet<T = unknown>(k: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(k) as string) as T;
  } catch {
    return null;
  }
}
export function lsSet(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* quota o modalità privata */
  }
}
