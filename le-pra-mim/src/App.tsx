import { useCallback, useEffect, useRef, useState } from 'react';
import CropEditor from './components/CropEditor';
import Home from './components/Home';
import Processing from './components/Processing';
import ResultView from './components/ResultView';
import SettingsView from './components/SettingsView';
import { summarizeWithAi } from './lib/ai';
import { DOC_TYPES } from './lib/classify';
import { formatDate } from './lib/extract';
import { deleteDoc, listDocs, newId, saveDoc, type DocRecord } from './lib/history';
import { cropPerspective, enhanceForOcr, loadImage } from './lib/image';
import { recognize, warmUpOcr } from './lib/ocr';
import type { Point } from './lib/perspective';
import { useSettings } from './lib/settings';
import { summarize, type Summary } from './lib/summary';
import { cleanText, lines, truncate } from './lib/text';

type View =
  | { name: 'home' }
  | { name: 'crop'; canvas: HTMLCanvasElement; origin: DocRecord['origin'] }
  | { name: 'processing'; stage: string; pct: number }
  | { name: 'result'; doc: DocRecord; fresh: boolean }
  | { name: 'settings' };

export function docTitle(summary: Summary, text: string): string {
  const info = DOC_TYPES[summary.type];
  const value = summary.highlights.find((h) => /valor/i.test(h.label))?.value;
  if (value) return `${info.label} · ${value}`;
  if (summary.type === 'outro' || summary.type === 'aviso') return truncate(lines(text)[0] ?? info.label, 48);
  return info.label;
}

export default function App() {
  const [settings, update] = useSettings();
  const [view, setView] = useState<View>({ name: 'home' });
  const [history, setHistory] = useState<DocRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aiState, setAiState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const cancelled = useRef(false);

  // Tema, tamanho do texto e espaçamento aplicados na raiz
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
    root.style.setProperty('--font-scale', String(settings.fontScale));
    root.setAttribute('data-spacing', settings.readingSpacing ? 'on' : 'off');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim() || '#FBF7EF');
  }, [settings.theme, settings.fontScale, settings.readingSpacing]);

  const refresh = useCallback(() => listDocs().then(setHistory), []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Ao trocar de tela, leva o foco ao título (leitores de tela anunciam a nova tela)
  useEffect(() => {
    window.scrollTo(0, 0);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-autofocus]')?.focus());
  }, [view.name]);

  const runAi = useCallback(
    async (doc: DocRecord) => {
      setAiState({ busy: true });
      try {
        const s = await summarizeWithAi(doc.text, settings.geminiKey, doc.summary.type);
        const updated = { ...doc, summary: s, title: docTitle(s, doc.text) };
        setView((v) => (v.name === 'result' && v.doc.id === doc.id ? { ...v, doc: updated } : v));
        if (settings.keepHistory) await saveDoc(updated).then(refresh).catch(() => {});
        setAiState({ busy: false });
      } catch (e) {
        setAiState({ busy: false, error: (e as Error).message });
      }
    },
    [settings.geminiKey, settings.keepHistory, refresh],
  );

  const finish = useCallback(
    async (raw: string, origin: DocRecord['origin'], ocrConfidence?: number) => {
      const text = cleanText(raw);
      if (text.replace(/\s/g, '').length < 3) {
        setView({ name: 'home' });
        setError(
          origin === 'texto'
            ? 'O texto está vazio.'
            : 'Não consegui encontrar texto. Tente outra foto com mais luz, o papel reto e o celular parado.',
        );
        return;
      }
      const summary = summarize(text);
      if (ocrConfidence !== undefined && ocrConfidence < 60) {
        summary.warnings.push('A leitura da foto teve pouca confiança: pode haver palavras erradas. Se puder, tire outra foto com mais luz.');
      }
      const doc: DocRecord = { id: newId(), createdAt: Date.now(), title: docTitle(summary, text), text, summary, origin, ocrConfidence };
      setAiState({ busy: false });
      setView({ name: 'result', doc, fresh: true });
      if (settings.keepHistory) saveDoc(doc).then(refresh).catch(() => {});
      if (settings.useAi && settings.geminiKey) runAi(doc);
    },
    [settings.keepHistory, settings.useAi, settings.geminiKey, refresh, runAi],
  );

  // Texto compartilhado de outro app (menu "Compartilhar" do celular, via manifest share_target)
  const sharedHandled = useRef(false);
  useEffect(() => {
    if (sharedHandled.current) return;
    sharedHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    const shared = [params.get('title'), params.get('text')].filter(Boolean).join('\n');
    if (shared) {
      window.history.replaceState(null, '', window.location.pathname);
      finish(shared, 'texto');
    }
  }, [finish]);

  const progress = (stage: string, pct: number) => {
    if (!cancelled.current) setView({ name: 'processing', stage, pct });
  };

  const onFile = async (file: File, fromCamera: boolean) => {
    setError(null);
    cancelled.current = false;
    try {
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        progress('Abrindo o PDF', 0);
        const { readPdf, MAX_PAGES } = await import('./lib/pdf');
        const r = await readPdf(file, progress);
        if (cancelled.current) return;
        await finish(r.text, 'pdf');
        if (r.truncated) setError(`O PDF tem ${r.pages} páginas. Li só as ${MAX_PAGES} primeiras.`);
      } else if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name)) {
        progress('Abrindo a foto', 0);
        warmUpOcr();
        const canvas = await loadImage(file);
        setView({ name: 'crop', canvas, origin: fromCamera ? 'foto' : 'imagem' });
      } else {
        setError('Esse tipo de arquivo não é aceito. Envie uma foto (JPG, PNG) ou um PDF.');
      }
    } catch (e) {
      console.error(e);
      setView({ name: 'home' });
      setError(
        /heic|heif|decode|source image/i.test(String(e))
          ? 'Não consegui abrir essa foto. Se for do iPhone (HEIC), tente enviar como JPG ou tire a foto pelo próprio app.'
          : 'Não consegui ler esse arquivo. Tente de novo ou use outra foto.',
      );
    }
  };

  const onCropDone = async (canvas: HTMLCanvasElement, corners: Point[], origin: DocRecord['origin']) => {
    cancelled.current = false;
    try {
      progress('Endireitando o papel', 0);
      await new Promise((r) => setTimeout(r, 30)); // deixa a tela de progresso aparecer
      const flat = cropPerspective(canvas, corners);
      const ready = enhanceForOcr(flat);
      progress('Preparando o leitor', 0);
      const r = await recognize(ready, progress);
      if (cancelled.current) return;
      await finish(r.text, origin, r.confidence);
    } catch (e) {
      console.error(e);
      setView({ name: 'home' });
      setError('A leitura falhou. Verifique se há espaço no aparelho e tente de novo.');
    }
  };

  const openDoc = (doc: DocRecord) => {
    setAiState({ busy: false });
    setView({ name: 'result', doc, fresh: false });
  };

  const removeDoc = async (id: string) => {
    await deleteDoc(id).catch(() => {});
    await refresh();
    setView({ name: 'home' });
  };

  switch (view.name) {
    case 'crop':
      return (
        <CropEditor
          source={view.canvas}
          onCancel={() => setView({ name: 'home' })}
          onDone={(canvas, corners) => onCropDone(canvas, corners, view.origin)}
        />
      );
    case 'processing':
      return (
        <Processing
          stage={view.stage}
          pct={view.pct}
          onCancel={() => {
            cancelled.current = true;
            setView({ name: 'home' });
          }}
        />
      );
    case 'result':
      return (
        <ResultView
          key={view.doc.id}
          doc={view.doc}
          settings={settings}
          autoRead={view.fresh && settings.autoRead}
          ai={aiState}
          canUseAi={!!settings.geminiKey}
          onAi={() => runAi(view.doc)}
          onBack={() => setView({ name: 'home' })}
          onDelete={() => removeDoc(view.doc.id)}
          onRate={(rate) => update({ rate })}
        />
      );
    case 'settings':
      return (
        <SettingsView
          settings={settings}
          update={update}
          historyCount={history.length}
          onHistoryCleared={refresh}
          onBack={() => setView({ name: 'home' })}
        />
      );
    default:
      return (
        <Home
          history={history}
          error={error}
          onDismissError={() => setError(null)}
          onFile={onFile}
          onText={(t) => finish(t, 'texto')}
          onOpen={openDoc}
          onSettings={() => setView({ name: 'settings' })}
          formatDate={(ts) => formatDate(new Date(ts))}
        />
      );
  }
}
