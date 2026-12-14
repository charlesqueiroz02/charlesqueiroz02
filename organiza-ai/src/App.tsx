import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Download, LayoutDashboard, ListChecks, Loader2, Monitor, Moon, PiggyBank, RefreshCw, Share, Sparkles, Sun, Target, Upload, X, type LucideIcon } from 'lucide-react';
import { Dashboard } from './components/Dashboard';
import { Importer } from './components/Importer';
import { Assistant } from './components/Assistant';
import { useThemeMode, type ThemeMode } from './lib/theme';
import { applyUpdate, promptInstall, usePwa } from './lib/pwa';
import { daysSince, needsBackup, saveBackup, snoozeReminder, useBackupState } from './lib/backup';
import { useStore } from './store';

// Telas carregadas sob demanda (abre mais rápido no celular)
const Transactions = lazy(() => import('./components/Transactions').then(m => ({ default: m.Transactions })));
const Budget = lazy(() => import('./components/Budget').then(m => ({ default: m.Budget })));
const Goals = lazy(() => import('./components/Goals').then(m => ({ default: m.Goals })));
const Advisor = lazy(() => import('./components/Advisor').then(m => ({ default: m.Advisor })));

export type TabId = 'painel' | 'importar' | 'lancamentos' | 'orcamento' | 'objetivos' | 'organizador';

const TABS: { id: TabId; label: string; short: string; Icon: LucideIcon }[] = [
  { id: 'painel', label: 'Painel', short: 'Painel', Icon: LayoutDashboard },
  { id: 'importar', label: 'Importar', short: 'Importar', Icon: Upload },
  { id: 'lancamentos', label: 'Lançamentos', short: 'Lançam.', Icon: ListChecks },
  { id: 'orcamento', label: 'Orçamento', short: 'Orçam.', Icon: PiggyBank },
  { id: 'objetivos', label: 'Objetivos', short: 'Metas', Icon: Target },
  { id: 'organizador', label: 'Organizador IA', short: 'IA', Icon: Sparkles },
];

const THEME: Record<ThemeMode, { label: string; Icon: LucideIcon }> = {
  auto: { label: 'Tema automático', Icon: Monitor },
  light: { label: 'Tema claro', Icon: Sun },
  dark: { label: 'Tema escuro', Icon: Moon },
};

const fromHash = (): TabId => {
  // Arquivos recebidos pelo "Compartilhar" do celular abrem direto na tela Importar
  if (new URLSearchParams(window.location.search).has('compartilhado')) return 'importar';
  const h = window.location.hash.slice(1) as TabId;
  return TABS.some(t => t.id === h) ? h : 'painel';
};

export default function App() {
  const [tab, setTab] = useState<TabId>(fromHash);
  const theme = useThemeMode();
  const pwa = usePwa();
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    const onHash = () => setTab(fromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = (t: TabId) => {
    window.location.hash = t;
    setTab(t);
    window.scrollTo({ top: 0 });
  };

  const showInstall = !pwa.installed && (pwa.canInstall || pwa.isIos);
  const install = () => (pwa.canInstall ? promptInstall() : setIosHelp(true));
  const ThemeIcon = THEME[theme.mode].Icon;
  const nextTheme = theme.mode === 'auto' ? 'claro' : theme.mode === 'light' ? 'escuro' : 'automático';

  return (
    <div className="min-h-dvh pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-8">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 sm:gap-4">
          <button type="button" onClick={() => go('painel')} className="flex shrink-0 items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <span className="text-[17px] font-bold tracking-tight">Organiza <span className="text-brand">AI</span></span>
          </button>
          <nav className="hidden gap-0.5 lg:flex" aria-label="Telas">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                aria-current={tab === id ? 'page' : undefined}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-colors xl:px-3 ${tab === id ? 'bg-brand-soft text-brand-dark' : 'text-muted hover:text-ink'}`}
              >
                <Icon className="h-4 w-4" aria-hidden />{label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            {showInstall && (
              <button
                type="button"
                onClick={install}
                className="flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-[13px] font-semibold text-brand hover:bg-brand-soft"
              >
                <Download className="h-4 w-4" aria-hidden /><span>Instalar<span className="hidden sm:inline"> app</span></span>
              </button>
            )}
            <button
              type="button"
              onClick={theme.cycle}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-card text-muted hover:text-ink"
              aria-label={`${THEME[theme.mode].label}. Tocar para usar o tema ${nextTheme}`}
              title={`${THEME[theme.mode].label} (tocar para ${nextTheme})`}
            >
              <ThemeIcon className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      </header>

      {pwa.updateReady && (
        <div className="border-b border-line bg-brand-soft">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[13.5px] text-brand-dark">
            <RefreshCw className="h-4 w-4" aria-hidden />
            <span>Nova versão do app disponível.</span>
            <button type="button" onClick={applyUpdate} className="font-semibold underline underline-offset-2">Atualizar agora</button>
          </div>
        </div>
      )}

      <BackupReminder />

      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4 sm:py-5">
        <ScreenBoundary key={tab}>
        <Suspense fallback={<div className="flex justify-center py-16 text-muted"><Loader2 className="h-6 w-6 animate-spin" /></div>}>
          {tab === 'painel' && <Dashboard go={go} />}
          {tab === 'importar' && <Importer go={go} />}
          {tab === 'lancamentos' && <Transactions />}
          {tab === 'orcamento' && <Budget />}
          {tab === 'objetivos' && <Goals />}
          {tab === 'organizador' && <Advisor />}
        </Suspense>
        </ScreenBoundary>
      </main>

      <Assistant tab={tab} go={go} />

      {/* Barra inferior no celular e no tablet */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Telas">
        <div className="mx-auto grid max-w-2xl grid-cols-6">
          {TABS.map(({ id, short, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => go(id)}
              aria-current={tab === id ? 'page' : undefined}
              aria-label={label}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium sm:text-[12px] ${tab === id ? 'text-brand' : 'text-muted'}`}
            >
              <Icon className="h-5 w-5" aria-hidden />{short}
            </button>
          ))}
        </div>
      </nav>

      {iosHelp && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="ios-title" onClick={() => setIosHelp(false)}>
          <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h2 id="ios-title" className="text-[16px] font-semibold">Instalar no iPhone ou iPad</h2>
              <button type="button" onClick={() => setIosHelp(false)} className="p-1 text-muted" aria-label="Fechar"><X className="h-5 w-5" /></button>
            </div>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px] leading-relaxed">
              <li>No Safari, toque em <Share className="inline h-4 w-4 align-[-2px] text-brand" aria-label="Compartilhar" /> <b>Compartilhar</b>.</li>
              <li>Escolha <b>Adicionar à Tela de Início</b>.</li>
              <li>Toque em <b>Adicionar</b>. O Organiza abre como app, em tela cheia.</li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}

/** Se uma tela falhar ao carregar ou quebrar, mostra um aviso com "Tentar de novo" em vez de tela branca. */
class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error('Falha ao abrir a tela:', err);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <p className="text-[16px] font-semibold">Não foi possível abrir esta tela.</p>
        <p className="mt-1 text-[14px] text-muted">{navigator.onLine ? 'Algo deu errado.' : 'Você está sem internet e esta parte ainda não foi salva no aparelho.'}</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-4 min-h-10 rounded-xl bg-primary px-4 text-[14px] font-semibold text-on-primary">Tentar de novo</button>
      </div>
    );
  }
}

/** Lembrete discreto: há dados novos sem backup (nunca feito, ou o último tem 7+ dias). */
function BackupReminder() {
  const { data } = useStore();
  const state = useBackupState();
  const [saving, setSaving] = useState(false);
  const real = data.transactions.some(t => t.source !== 'exemplo');
  if (!needsBackup(state, real)) return null;
  const ago = daysSince(state.backupAt);
  const save = async () => {
    setSaving(true);
    try {
      await saveBackup(data);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="border-b border-line bg-warn-soft" role="status">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-[13.5px] text-warn">
        <Download className="h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 basis-56">
          {ago === null ? 'Seus dados estão só neste aparelho. Faça um backup para não perdê-los.' : `Último backup há ${ago} dias e houve mudanças depois. Faça um novo.`}
        </span>
        <button type="button" onClick={save} disabled={saving} className="font-semibold underline underline-offset-2 disabled:opacity-60">
          Fazer backup agora
        </button>
        <button type="button" onClick={() => snoozeReminder()} className="text-[12.5px] underline underline-offset-2 opacity-80">
          Lembrar depois
        </button>
      </div>
    </div>
  );
}
