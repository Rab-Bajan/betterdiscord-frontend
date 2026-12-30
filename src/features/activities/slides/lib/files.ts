// Fájlok fel- és letöltése a diákhoz. A hibák magyar, felhasználónak szóló szövegek.
import { arrayOrEmpty, isRecord, stringField } from '../../../../shared/lib/guards';

export const errorText = (err: unknown): string => (err instanceof Error && err.message ? err.message : 'Ismeretlen hiba történt.');

/** Uploads one file and returns its `/uploads/…` path, which has to match `allowed`. */
export async function uploadFile(file: File, allowed: RegExp): Promise<string> {
  const extension = /\.[^.]+$/.exec(file.name)?.[0] ?? '';
  if (!allowed.test(`/uploads/x${extension}`)) throw new Error('Ez a fájltípus itt nem használható.');
  const body = new FormData();
  body.append('files', file);
  const res = await fetch('/api/upload', { method: 'POST', body }).catch(() => null);
  const data: unknown = res?.ok ? await res.json() : null;
  const url = isRecord(data) ? stringField(arrayOrEmpty(data.files)[0], 'url') : undefined;
  if (!url || !allowed.test(url)) throw new Error('Nem sikerült feltölteni a fájlt.');
  return url;
}

export async function loadBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) throw new Error('A fájl nem tölthető le a szerverről.');
  return new Uint8Array(await res.arrayBuffer());
}

export const imageSize = (url: string): Promise<{ width: number; height: number }> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
    img.onerror = () => reject(new Error('A kép nem olvasható.'));
    img.src = url;
  });

export function saveFile(bytes: Uint8Array, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
