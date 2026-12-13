/** Preparação do arquivo no navegador antes de mandar para a IA. */

export const MAX_FILE_BYTES = 3 * 1024 * 1024;

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/**
 * Fotos de celular passam fácil de 5 MB. Reduzimos para no máximo 2000 px no lado
 * maior em JPEG: continua legível para a IA e cabe no limite de envio.
 */
async function shrinkImage(file: File): Promise<Blob> {
  if (file.size < 1.2 * 1024 * 1024 && file.type !== 'image/heic') return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b ?? file), 'image/jpeg', 0.85));
}

export type FileKind = 'pdf' | 'imagem' | 'csv' | 'ofx' | 'desconhecido';

export function fileKind(file: File): FileKind {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/.test(name)) return 'imagem';
  if (name.endsWith('.ofx')) return 'ofx';
  if (file.type === 'text/csv' || /\.(csv|txt)$/.test(name)) return 'csv';
  return 'desconhecido';
}

/** Devolve o arquivo em base64 (sem o prefixo data:) e o tipo, prontos para /api/extract. */
export async function toUpload(file: File): Promise<{ fileBase64: string; mimeType: string; bytes: number }> {
  const kind = fileKind(file);
  const blob = kind === 'imagem' ? await shrinkImage(file) : file;
  if (blob.size > MAX_FILE_BYTES) {
    throw new Error(kind === 'pdf'
      ? 'PDF maior que 3 MB. Exporte só as páginas dos lançamentos ou divida o arquivo.'
      : 'Imagem grande demais mesmo após reduzir. Tire a foto de novo mais de perto.');
  }
  const dataUrl = await readAsDataUrl(blob);
  const mimeType = kind === 'pdf' ? 'application/pdf' : blob.type || file.type || 'image/jpeg';
  return { fileBase64: dataUrl.slice(dataUrl.indexOf(',') + 1), mimeType, bytes: blob.size };
}

/** Lê arquivo de texto tentando UTF-8 e, se vier com caracteres quebrados, Latin-1 (comum em bancos). */
export async function readText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buf);
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf8;
}
