import { lazy, Suspense, useEffect, useState } from 'react';
import { LayoutDashboard, ListChecks, Loader2, PiggyBank, Sparkles, Target, Upload, type LucideIcon } from 'lucide-react';
import { Dashboard } from './components/Dashboard';
import { Importer } from './components/Importer';

// Telas pesadas (gráficos) carregam sob demanda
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

const fromHash = (): TabId => {
  const h = window.location.hash.slice(1) as TabId;
  return TABS.some(t => t.id === h) ? h : 'painel';
};

export default function App() {
  const [tab, setTab] = useState<TabId>(fromHash);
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

  return (
    <div className="min-h-dvh pb-20 md:pb-8">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <button type="button" onClick={() => go('painel')} className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-8 w-8" />
            <span className="text-[17px] font-bold tracking-tight">Organiza <span className="text-brand">AI</span></span>
          </button>
          <nav className="hidden gap-1 md:flex" aria-label="Telas">
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => go(id)}
                aria-current={tab === id ? 'page' : undefined}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors ${tab === id ? 'bg-brand-soft text-brand-dark' : 'text-muted hover:text-ink'}`}
              >
                <Icon className="h-4 w-4" aria-hidden />{label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5">
        <Suspense fallback={<div className="flex justify-center py-16 text-muted"><Loader2 className="h-6 w-6 animate-spin" /></div>}>
          {tab === 'painel' && <Dashboard go={go} />}
          {tab === 'importar' && <Importer go={go} />}
          {tab === 'lancamentos' && <Transactions />}
          {tab === 'orcamento' && <Budget />}
          {tab === 'objetivos' && <Goals />}
          {tab === 'organizador' && <Advisor />}
        </Suspense>
      </main>

      {/* Barra inferior no celular */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Telas">
        {TABS.map(({ id, short, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => go(id)}
            aria-current={tab === id ? 'page' : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium ${tab === id ? 'text-brand' : 'text-muted'}`}
          >
            <Icon className="h-5 w-5" aria-hidden />{short}
          </button>
        ))}
      </nav>
    </div>
  );
}
