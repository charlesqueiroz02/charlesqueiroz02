import { AlertTriangle, Copy, Info, Pause, Play, Share2, SkipBack, SkipForward, Sparkles, Square, Trash2, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DOC_TYPES } from '../lib/classify';
import { maskSensitive } from '../lib/extract';
import type { DocRecord } from '../lib/history';
import type { Settings } from '../lib/settings';
import { chunkForSpeech, Reader, speechSupported, type PlayerState } from '../lib/speech';
import { splitSentences } from '../lib/text';
import { Button, TopBar } from './ui';

export const RATES = [0.6, 0.8, 1, 1.2, 1.5, 1.8];

interface Props {
  doc: DocRecord;
  settings: Settings;
  autoRead: boolean;
  ai: { busy: boolean; error?: string };
  canUseAi: boolean;
  onAi: () => void;
  onBack: () => void;
  onDelete: () => void;
  onRate: (r: number) => void;
}

type Mode = 'resumo' | 'completo';

export default function ResultView({ doc, settings, autoRead, ai, canUseAi, onAi, onBack, onDelete, onRate }: Props) {
  const { summary } = doc;
  const info = DOC_TYPES[summary.type];
  const summaryItems = useMemo(() => [...summary.sentences, ...summary.warnings], [summary]);
  const fullItems = useMemo(() => chunkForSpeech(splitSentences(doc.text)), [doc.text]);

  const [mode, setMode] = useState<Mode>('resumo');
  const [state, setState] = useState<PlayerState>('idle');
  const [index, setIndex] = useState(-1);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const readerRef = useRef<Reader | null>(null);
  if (!readerRef.current) readerRef.current = new Reader({ onIndex: setIndex, onState: setState });
  const reader = readerRef.current;
  reader.voiceURI = settings.voiceURI;
  reader.hideDocNumbers = settings.hideDocNumbers;

  const start = (m: Mode, from = 0) => {
    setMode(m);
    reader.load(m === 'resumo' ? summaryItems : fullItems);
    reader.rate = settings.rate;
    reader.play(from);
  };

  // Lê o resumo assim que o documento abre (se a pessoa quiser)
  useEffect(() => {
    if (autoRead && speechSupported()) {
      const t = setTimeout(() => start('resumo'), 350);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Se a IA trocar o resumo enquanto ele é lido, recomeça com o novo
  const prevSummary = useRef(summary);
  useEffect(() => {
    if (prevSummary.current !== summary && mode === 'resumo' && reader.status !== 'idle') start('resumo');
    prevSummary.current = summary;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);

  useEffect(() => () => reader.stop(), [reader]);

  // Mantém a frase lida visível
  useEffect(() => {
    if (index < 0) return;
    document.getElementById(`${mode}-${index}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [index, mode]);

  const changeRate = (dir: 1 | -1) => {
    const i = RATES.findIndex((r) => r >= settings.rate - 0.001);
    const next = RATES[Math.max(0, Math.min(RATES.length - 1, (i < 0 ? 2 : i) + dir))];
    onRate(next);
    reader.setRate(next);
  };

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2500);
  };

  const shareText = () => `${summary.sentences.join(' ')}\n\n${settings.hideDocNumbers ? maskSensitive(doc.text) : doc.text}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText());
      flash('Texto copiado.');
    } catch {
      flash('Não foi possível copiar.');
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: doc.title, text: shareText() });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') copy();
    }
  };

  const active = (m: Mode, i: number) => mode === m && index === i && state !== 'idle';
  const playing = state === 'playing';

  return (
    <div className="min-h-dvh pb-40">
      <TopBar title={doc.title} onBack={onBack} />

      <main className="mx-auto grid max-w-2xl grid-cols-1 gap-5 px-4 pt-4 [&>*]:min-w-0">
        {/* RESUMO */}
        <section aria-labelledby="resumo-h" className="rounded-3xl border-2 border-line bg-surface p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 font-bold">
              <span aria-hidden>{info.emoji}</span> {info.label}
            </span>
            {summary.source === 'ia' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-sm">
                <Sparkles aria-hidden className="h-4 w-4" /> resumo feito com IA
              </span>
            )}
          </div>
          <h2 id="resumo-h" className="mt-3 text-sm font-bold uppercase tracking-wide text-muted">
            O essencial
          </h2>
          <div className="reading mt-1 grid gap-2 text-xl leading-relaxed">
            {summary.sentences.map((s, i) => (
              <p key={i} id={`resumo-${i}`} className={active('resumo', i) ? 'rounded-lg bg-mark text-mark-ink' : ''}>
                {s}
              </p>
            ))}
          </div>

          {summary.highlights.length > 0 && (
            <dl className="mt-4 grid grid-cols-2 gap-2">
              {summary.highlights.map((h) => (
                <div key={h.label} className="rounded-2xl bg-surface-2 p-3">
                  <dt className="text-sm text-muted">{h.label}</dt>
                  <dd className="text-xl font-bold">{h.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {summary.warnings.length > 0 && (
            <ul className="mt-4 grid gap-2">
              {summary.warnings.map((w, i) => (
                <li
                  key={i}
                  id={`resumo-${summary.sentences.length + i}`}
                  className={`flex items-start gap-2 rounded-2xl border-2 border-warn-line bg-warn-bg p-3 text-warn-ink ${active('resumo', summary.sentences.length + i) ? 'outline outline-4 outline-mark' : ''}`}
                >
                  <AlertTriangle aria-hidden className="mt-1 h-5 w-5 shrink-0" />
                  <span className="reading">{w}</span>
                </li>
              ))}
            </ul>
          )}

          <Button
            variant="primary"
            className="mt-4 w-full min-h-[3.75rem] text-xl"
            disabled={!speechSupported()}
            onClick={() => (mode === 'resumo' && state !== 'idle' ? reader.toggle() : start('resumo'))}
            icon={mode === 'resumo' && playing ? <Pause aria-hidden className="h-7 w-7" /> : <Volume2 aria-hidden className="h-7 w-7" />}
          >
            {mode === 'resumo' && playing ? 'Pausar' : 'Ouvir resumo'}
          </Button>

          {canUseAi && summary.source !== 'ia' && (
            <Button className="mt-2 w-full" onClick={onAi} disabled={ai.busy} icon={<Sparkles aria-hidden className="h-5 w-5" />}>
              {ai.busy ? 'Melhorando o resumo…' : 'Melhorar resumo com IA'}
            </Button>
          )}
          {ai.error && (
            <p role="status" className="mt-2 text-base text-danger">
              {ai.error} O resumo acima foi feito no aparelho.
            </p>
          )}
        </section>

        <p className="flex items-start gap-2 rounded-2xl bg-surface-2 p-3 text-base">
          <Info aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
          <span>
            Resumo automático: pode conter erros ou deixar algo de fora. <strong>Confira sempre o texto completo abaixo.</strong>
            {info.sensitive && ' Em assuntos de saúde ou da Justiça, confirme com um profissional.'}
          </span>
        </p>

        {/* TEXTO COMPLETO */}
        <section aria-labelledby="texto-h">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="texto-h" className="text-xl font-bold">
              Texto completo
            </h2>
            <Button
              onClick={() => (mode === 'completo' && state !== 'idle' ? reader.toggle() : start('completo'))}
              disabled={!speechSupported()}
              icon={mode === 'completo' && playing ? <Pause aria-hidden className="h-6 w-6" /> : <Volume2 aria-hidden className="h-6 w-6" />}
            >
              {mode === 'completo' && playing ? 'Pausar' : 'Ouvir tudo'}
            </Button>
          </div>
          <p className="mt-1 text-base text-muted">Toque numa frase para ouvir a partir dela.</p>
          <div className="reading mt-3 grid gap-1 rounded-3xl border-2 border-line bg-surface p-4 text-lg leading-relaxed">
            {fullItems.map((s, i) => (
              <p key={i} className="break-words">
                <span
                  id={`completo-${i}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => start('completo', i)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), start('completo', i))}
                  className={`cursor-pointer rounded px-0.5 ${active('completo', i) ? 'bg-mark text-mark-ink' : 'hover:bg-surface-2'}`}
                >
                  {s}
                </span>
              </p>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-2 gap-2 text-base">
          <Button className="px-2" onClick={copy} icon={<Copy aria-hidden className="h-5 w-5" />}>
            Copiar
          </Button>
          <Button className="px-2" onClick={share} icon={<Share2 aria-hidden className="h-5 w-5" />}>
            Compartilhar
          </Button>
          {confirmDelete ? (
            <div className="col-span-2 grid grid-cols-2 gap-2 rounded-2xl border-2 border-danger p-2">
              <p className="col-span-2 text-center font-bold">Apagar este documento do aparelho?</p>
              <Button onClick={() => setConfirmDelete(false)}>Não</Button>
              <Button variant="danger" onClick={onDelete}>
                Sim, apagar
              </Button>
            </div>
          ) : (
            <Button variant="danger" className="col-span-2" onClick={() => setConfirmDelete(true)} icon={<Trash2 aria-hidden className="h-5 w-5" />}>
              Apagar
            </Button>
          )}
        </div>
        {!speechSupported() && <p className="text-danger">Este navegador não tem leitura em voz alta. Tente o Chrome ou o Safari atualizados.</p>}
      </main>

      {notice && (
        <div role="status" className="fixed inset-x-0 bottom-36 mx-auto w-fit rounded-full bg-ink px-5 py-2 text-bg">
          {notice}
        </div>
      )}

      {/* CONTROLES DE LEITURA */}
      {state !== 'idle' && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-line bg-surface pb-[calc(env(safe-area-inset-bottom)+0.5rem)] pt-2 shadow-[0_-4px_16px_rgba(0,0,0,0.12)]">
          <div className="mx-auto max-w-2xl px-3">
            <p className="text-center text-sm text-muted" aria-live="off">
              {mode === 'resumo' ? 'Lendo o resumo' : 'Lendo o texto completo'} · frase {Math.max(0, index) + 1} de {(mode === 'resumo' ? summaryItems : fullItems).length}
            </p>
            <div className="mt-1 flex items-center justify-center gap-2">
              <Button variant="ghost" onClick={() => reader.prev()} aria-label="Frase anterior">
                <SkipBack aria-hidden className="h-7 w-7" />
              </Button>
              <Button variant="primary" className="h-16 w-16 !rounded-full" onClick={() => reader.toggle()} aria-label={playing ? 'Pausar' : 'Continuar'}>
                {playing ? <Pause aria-hidden className="h-8 w-8" /> : <Play aria-hidden className="h-8 w-8" />}
              </Button>
              <Button variant="ghost" onClick={() => reader.next()} aria-label="Próxima frase">
                <SkipForward aria-hidden className="h-7 w-7" />
              </Button>
              <Button variant="ghost" onClick={() => reader.stop()} aria-label="Parar leitura">
                <Square aria-hidden className="h-6 w-6" />
              </Button>
            </div>
            <div className="mt-1 flex items-center justify-center gap-2" role="group" aria-label="Velocidade da voz">
              <Button variant="secondary" className="min-h-[2.5rem] px-3" onClick={() => changeRate(-1)} aria-label="Mais devagar">
                🐢 −
              </Button>
              <span className="w-24 text-center font-bold" aria-live="polite">
                {settings.rate.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}x
              </span>
              <Button variant="secondary" className="min-h-[2.5rem] px-3" onClick={() => changeRate(1)} aria-label="Mais rápido">
                + 🐇
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
