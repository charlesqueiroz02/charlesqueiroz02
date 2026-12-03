/**
 * OCR em português 100% no aparelho (Tesseract compilado para WebAssembly).
 * O motor e o idioma são servidos pelo próprio app (public/ocr), sem CDN:
 * a imagem nunca sai do celular.
 */
import { createWorker, type Worker } from 'tesseract.js';

export type Progress = (stage: string, pct: number) => void;

let workerPromise: Promise<Worker> | null = null;
let currentProgress: Progress | null = null;

function assetUrl(path: string): string {
  return new URL(path, document.baseURI).href;
}

const STATUS_PT: Record<string, string> = {
  'loading tesseract core': 'Preparando o leitor',
  'initializing tesseract': 'Preparando o leitor',
  'loading language traineddata': 'Carregando o português',
  'initializing api': 'Preparando o leitor',
  'recognizing text': 'Lendo o texto',
};

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker('por', 1, {
      workerPath: assetUrl('ocr/worker.min.js'),
      corePath: assetUrl('ocr/core'),
      langPath: assetUrl('ocr/lang'),
      gzip: true,
      logger: (m) => {
        if (currentProgress && m.status) currentProgress(STATUS_PT[m.status] ?? 'Lendo o texto', m.progress ?? 0);
      },
    }).catch((e) => {
      workerPromise = null;
      throw e;
    });
  }
  return workerPromise;
}

/** Carrega o motor em segundo plano, para a primeira leitura ser mais rápida. */
export function warmUpOcr() {
  getWorker().catch(() => {});
}

export interface OcrResult {
  text: string;
  confidence: number; // 0-100
}

export async function recognize(image: HTMLCanvasElement, onProgress?: Progress): Promise<OcrResult> {
  currentProgress = onProgress ?? null;
  try {
    const worker = await getWorker();
    const { data } = await worker.recognize(image);
    return { text: data.text, confidence: data.confidence };
  } finally {
    currentProgress = null;
  }
}
