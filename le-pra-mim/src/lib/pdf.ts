/**
 * PDF: usa o texto embutido quando existe (rápido e exato). Páginas escaneadas (só imagem)
 * são desenhadas e passam pelo OCR. Tudo no aparelho.
 */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { enhanceForOcr } from './image';
import { recognize, type Progress } from './ocr';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const MAX_PAGES = 10;

interface TextItemLike {
  str: string;
  hasEOL?: boolean;
  transform?: number[];
}

/** Monta linhas a partir dos itens de texto do PDF, respeitando quebras e a posição vertical. */
function itemsToText(items: TextItemLike[]): string {
  let out = '';
  let lastY: number | null = null;
  for (const it of items) {
    const y = it.transform?.[5] ?? null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !out.endsWith('\n')) out += '\n';
    out += it.str;
    if (it.hasEOL) out += '\n';
    else if (it.str && !it.str.endsWith(' ')) out += ' ';
    lastY = y;
  }
  return out;
}

export async function readPdf(file: Blob, onProgress?: Progress): Promise<{ text: string; pages: number; truncated: boolean; usedOcr: boolean }> {
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const pages = Math.min(doc.numPages, MAX_PAGES);
  const parts: string[] = [];
  let usedOcr = false;
  for (let p = 1; p <= pages; p++) {
    onProgress?.(`Lendo a página ${p} de ${pages}`, (p - 1) / pages);
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    let text = itemsToText(content.items as TextItemLike[]).trim();
    if (text.replace(/\s/g, '').length < 20) {
      // página escaneada: desenha e passa pelo OCR
      usedOcr = true;
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const r = await recognize(enhanceForOcr(canvas), (stage, pct) => onProgress?.(`${stage} (página ${p} de ${pages})`, (p - 1 + pct) / pages));
      text = r.text.trim();
    }
    parts.push(text);
    page.cleanup();
  }
  const total = doc.numPages;
  await task.destroy();
  return { text: parts.join('\n\n'), pages: total, truncated: total > MAX_PAGES, usedOcr };
}
