import { Camera, ClipboardType, FileUp, Settings, ShieldCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import { DOC_TYPES } from '../lib/classify';
import type { DocRecord } from '../lib/history';
import { Button } from './ui';

interface Props {
  history: DocRecord[];
  error: string | null;
  onDismissError: () => void;
  onFile: (f: File, fromCamera: boolean) => void;
  onText: (t: string) => void;
  onOpen: (d: DocRecord) => void;
  onSettings: () => void;
  formatDate: (ts: number) => string;
}

export default function Home({ history, error, onDismissError, onFile, onText, onOpen, onSettings, formatDate }: Props) {
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');

  const pick = (fromCamera: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) onFile(f, fromCamera);
  };

  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pb-10 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <img src="./icon.svg" alt="" className="h-12 w-12 rounded-2xl" />
          <h1 tabIndex={-1} data-autofocus className="whitespace-nowrap text-2xl font-bold outline-none">
            Lê pra Mim
          </h1>
        </div>
        <Button variant="ghost" onClick={onSettings} aria-label="Ajustes" icon={<Settings aria-hidden className="h-6 w-6" />}>
          <span className="hidden text-base min-[420px]:inline">Ajustes</span>
        </Button>
      </header>

      <p className="mt-4 text-lg">Fotografe uma conta, bula, carta ou cardápio. Eu digo o essencial e leio tudo em voz alta.</p>

      {error && (
        <div role="alert" className="mt-4 flex items-start gap-3 rounded-2xl border-2 border-warn-line bg-warn-bg p-4 text-warn-ink">
          <p className="flex-1">{error}</p>
          <button onClick={onDismissError} className="font-bold underline" aria-label="Fechar aviso">
            Fechar
          </button>
        </div>
      )}

      <div className="mt-6 grid gap-3">
        <button
          type="button"
          onClick={() => camRef.current?.click()}
          className="flex min-h-[7rem] items-center gap-4 rounded-3xl bg-accent p-5 text-left text-accent-ink shadow-sm transition active:scale-[0.99]"
        >
          <Camera aria-hidden className="h-12 w-12 shrink-0" strokeWidth={2.2} />
          <span>
            <span className="block text-2xl font-bold">Fotografar documento</span>
            <span className="block text-base opacity-90">Use a câmera do celular</span>
          </span>
        </button>
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick(true)} />

        <div className="grid grid-cols-2 gap-3">
          <Button onClick={() => fileRef.current?.click()} className="min-h-[5rem] flex-col !gap-1" icon={<FileUp aria-hidden className="h-7 w-7" />}>
            Foto ou PDF
          </Button>
          <Button onClick={() => setPasting((p) => !p)} aria-expanded={pasting} className="min-h-[5rem] flex-col !gap-1" icon={<ClipboardType aria-hidden className="h-7 w-7" />}>
            Colar texto
          </Button>
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf,.pdf" className="hidden" onChange={pick(false)} />
      </div>

      {pasting && (
        <form
          className="mt-4 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onText(pasted);
            setPasted('');
            setPasting(false);
          }}
        >
          <label htmlFor="paste" className="font-bold">
            Cole aqui o texto (de um e-mail, mensagem ou site):
          </label>
          <textarea
            id="paste"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={6}
            className="reading w-full rounded-2xl border-2 border-line bg-surface p-3 text-ink"
          />
          <Button type="submit" variant="primary" disabled={!pasted.trim()}>
            Resumir e ler
          </Button>
        </form>
      )}

      <p className="mt-5 flex items-start gap-2 text-base text-muted">
        <ShieldCheck aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
        As fotos são lidas neste aparelho e não são enviadas para nenhum servidor.
      </p>

      <section className="mt-8" aria-labelledby="hist">
        <h2 id="hist" className="text-xl font-bold">
          Documentos lidos
        </h2>
        {history.length === 0 ? (
          <p className="mt-2 text-muted">Nenhum documento ainda. Os que você ler aparecem aqui.</p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-2">
            {history.map((d) => (
              <li key={d.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => onOpen(d)}
                  className="flex w-full items-start gap-3 rounded-2xl border-2 border-line bg-surface p-3 text-left transition hover:bg-surface-2"
                >
                  <span aria-hidden className="text-3xl leading-none">
                    {DOC_TYPES[d.summary.type].emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{d.title}</span>
                    <span className="block truncate text-base text-muted">{d.summary.sentences[0]}</span>
                    <span className="block text-sm text-muted">Lido em {formatDate(d.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
