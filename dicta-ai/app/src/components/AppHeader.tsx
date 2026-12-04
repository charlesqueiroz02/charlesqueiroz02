import React from 'react';
import { BookOpen, History, Mic, Settings } from 'lucide-react';

interface AppHeaderProps {
  historyCount: number;
  hasApiKey: boolean;
  onOpenDictionary: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
}

/** Topo fixo: marca e atalhos para dicionário, histórico e preferências */
export const AppHeader: React.FC<AppHeaderProps> = ({ historyCount, hasApiKey, onOpenDictionary, onOpenHistory, onOpenSettings }) => (
  <header className="sticky top-0 z-40 bg-[#090A0F]/90 backdrop-blur-xl border-b border-zinc-800/80 px-3 sm:px-8 py-2.5">
    <div className="flex items-center justify-between gap-2 max-w-5xl mx-auto">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-pink-500 flex items-center justify-center shadow-lg shadow-purple-500/20 ring-1 ring-white/20 shrink-0">
          <Mic className="w-5 h-5 text-white" />
        </div>
        <div className="leading-tight">
          <h1 className="font-extrabold text-base tracking-tight text-white">Dicta</h1>
          <span className="text-[10px] uppercase tracking-wider text-purple-300/80 font-semibold">AI Keyboard</span>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button onClick={onOpenDictionary} className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-purple-400" title="Dicionário" aria-label="Dicionário">
          <BookOpen className="w-4 h-4" />
        </button>
        <button onClick={onOpenHistory} className="relative p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-purple-400" title="Histórico" aria-label={`Histórico (${historyCount} ditados)`}>
          <History className="w-4 h-4" />
          {historyCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-purple-600 text-[9px] font-bold text-white flex items-center justify-center">
              {historyCount > 99 ? '99+' : historyCount}
            </span>
          )}
        </button>
        <button onClick={onOpenSettings} className="relative p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300" title="Preferências" aria-label={hasApiKey ? 'Preferências' : 'Preferências (chave da IA não configurada)'}>
          <Settings className="w-4 h-4" />
          {!hasApiKey && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-[#090A0F]" />}
        </button>
      </div>
    </div>
  </header>
);
