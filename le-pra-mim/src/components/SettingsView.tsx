import { Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { clearDocs } from '../lib/history';
import type { Settings } from '../lib/settings';
import { getPortugueseVoices, Reader, speechSupported } from '../lib/speech';
import { RATES } from './ResultView';
import { Button, Toggle, TopBar } from './ui';

interface Props {
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  historyCount: number;
  onHistoryCleared: () => void;
  onBack: () => void;
}

const THEMES: { id: Settings['theme']; label: string }[] = [
  { id: 'auto', label: 'Automático' },
  { id: 'claro', label: 'Claro' },
  { id: 'escuro', label: 'Escuro' },
  { id: 'contraste', label: 'Alto contraste' },
];

const SIZES = [0.9, 1, 1.15, 1.3, 1.5];

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border-2 border-line bg-surface p-4">
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

export default function SettingsView({ settings, update, historyCount, onHistoryCleared, onBack }: Props) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    getPortugueseVoices().then(setVoices);
  }, []);

  const test = () => {
    const r = new Reader();
    r.rate = settings.rate;
    r.voiceURI = settings.voiceURI;
    r.load(['Olá! Esta é a voz que vai ler seus documentos. A conta de R$ 187,43 vence em 15/12/2026.']);
    r.play();
  };

  return (
    <div className="min-h-dvh pb-12">
      <TopBar title="Ajustes" onBack={onBack} />
      <main className="mx-auto grid max-w-2xl gap-4 px-4 pt-4">
        <Card title="Tamanho do texto">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tamanho do texto">
            {SIZES.map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={settings.fontScale === s}
                onClick={() => update({ fontScale: s })}
                className={`min-h-[3rem] min-w-[3.5rem] rounded-2xl border-2 px-3 font-bold ${settings.fontScale === s ? 'border-accent bg-accent text-accent-ink' : 'border-line'}`}
                style={{ fontSize: `${s * 18}px` }}
              >
                A
              </button>
            ))}
          </div>
          <Toggle
            checked={settings.readingSpacing}
            onChange={(v) => update({ readingSpacing: v })}
            label="Mais espaço entre letras e linhas"
            hint="Ajuda quem tem dislexia ou cansa a vista."
          />
        </Card>

        <Card title="Cores">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Cores">
            {THEMES.map((t) => (
              <button
                key={t.id}
                role="radio"
                aria-checked={settings.theme === t.id}
                onClick={() => update({ theme: t.id })}
                className={`min-h-[3rem] rounded-2xl border-2 px-3 font-bold ${settings.theme === t.id ? 'border-accent bg-accent text-accent-ink' : 'border-line'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Card>

        <Card title="Voz">
          {!speechSupported() ? (
            <p className="text-danger">Este navegador não tem leitura em voz alta.</p>
          ) : (
            <>
              <label htmlFor="voice" className="block font-bold">
                Escolha a voz
              </label>
              <select
                id="voice"
                value={settings.voiceURI ?? ''}
                onChange={(e) => update({ voiceURI: e.target.value || null })}
                className="mt-1 min-h-[3rem] w-full rounded-2xl border-2 border-line bg-surface px-3 text-ink"
              >
                <option value="">Padrão do aparelho</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
              {voices.length === 0 && <p className="mt-1 text-base text-muted">Nenhuma voz em português encontrada. Instale uma nas configurações de voz do celular.</p>}

              <p className="mt-4 font-bold" id="rate-l">
                Velocidade: {settings.rate.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}x
              </p>
              <div className="mt-1 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="rate-l">
                {RATES.map((r) => (
                  <button
                    key={r}
                    role="radio"
                    aria-checked={settings.rate === r}
                    onClick={() => update({ rate: r })}
                    className={`min-h-[3rem] rounded-2xl border-2 px-3 font-bold ${settings.rate === r ? 'border-accent bg-accent text-accent-ink' : 'border-line'}`}
                  >
                    {r.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}x
                  </button>
                ))}
              </div>
              <Button className="mt-3" onClick={test} icon={<Volume2 aria-hidden className="h-5 w-5" />}>
                Testar voz
              </Button>
              <Toggle checked={settings.autoRead} onChange={(v) => update({ autoRead: v })} label="Ler o resumo assim que o documento abrir" />
              <Toggle
                checked={settings.hideDocNumbers}
                onChange={(v) => update({ hideDocNumbers: v })}
                label="Não falar CPF e número de cartão completos"
                hint="Útil em lugares públicos. Fala só os últimos dígitos."
              />
            </>
          )}
        </Card>

        <Card title="Privacidade e histórico">
          <p className="text-base">
            As fotos são lidas neste aparelho e nunca são guardadas. O histórico guarda só o texto e o resumo, e fica só aqui.
          </p>
          <Toggle checked={settings.keepHistory} onChange={(v) => update({ keepHistory: v })} label="Guardar documentos lidos" />
          {confirmClear ? (
            <div className="grid grid-cols-2 gap-2">
              <p className="col-span-2 font-bold">Apagar os {historyCount} documentos guardados?</p>
              <Button onClick={() => setConfirmClear(false)}>Não</Button>
              <Button
                variant="danger"
                onClick={async () => {
                  await clearDocs().catch(() => {});
                  onHistoryCleared();
                  setConfirmClear(false);
                }}
              >
                Sim, apagar
              </Button>
            </div>
          ) : (
            <Button variant="danger" disabled={!historyCount} onClick={() => setConfirmClear(true)}>
              Apagar histórico ({historyCount})
            </Button>
          )}
        </Card>

        <Card title="Resumo com IA (opcional)">
          <p className="text-base">
            Sem IA, o resumo é feito no próprio aparelho e funciona sem internet. Com IA, o resumo fica mais completo em documentos variados.
            Só o <strong>texto</strong> é enviado ao Google Gemini — nunca a foto — e CPF, CNPJ e números de cartão são escondidos antes.
          </p>
          <Toggle checked={settings.useAi} onChange={(v) => update({ useAi: v })} label="Melhorar resumos com IA automaticamente" />
          <label htmlFor="key" className="mt-2 block font-bold">
            Chave gratuita do Gemini
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="key"
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={settings.geminiKey}
              onChange={(e) => update({ geminiKey: e.target.value.trim() })}
              placeholder="Cole a chave aqui"
              className="min-h-[3rem] min-w-0 flex-1 rounded-2xl border-2 border-line bg-surface px-3 text-ink"
            />
            <Button onClick={() => setShowKey((s) => !s)}>{showKey ? 'Ocultar' : 'Mostrar'}</Button>
          </div>
          <p className="mt-1 text-base text-muted">
            Crie a chave em{' '}
            <a className="font-bold text-accent underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              aistudio.google.com/apikey
            </a>
            . Ela fica salva só neste aparelho.
          </p>
        </Card>

        <p className="text-center text-sm text-muted">Lê pra Mim · versão {__APP_VERSION__}</p>
      </main>
    </div>
  );
}
