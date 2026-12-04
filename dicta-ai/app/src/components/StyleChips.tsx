import React from 'react';
import { Layers } from 'lucide-react';
import { DictationMode } from '../types';
import { MODES } from '../lib/modes';

interface StyleChipsProps {
  selectedMode: DictationMode;
  disabled: boolean;
  onSelect: (mode: DictationMode) => void;
}

/** Seleção do estilo do texto (chat, e-mail, tópicos…) */
export const StyleChips: React.FC<StyleChipsProps> = ({ selectedMode, disabled, onSelect }) => (
  <div className="space-y-2">
    <span className="font-semibold uppercase tracking-wider text-[11px] text-zinc-400 flex items-center gap-1.5 px-1">
      <Layers className="w-3.5 h-3.5 text-purple-400" /> Estilo do texto
    </span>
    <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar -mx-3.5 px-3.5">
      {MODES.map((m) => {
        const Icon = m.icon;
        const sel = selectedMode === m.id;
        return (
          <button
            key={m.id}
            onClick={() => onSelect(m.id)}
            disabled={disabled}
            aria-pressed={sel}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all border disabled:opacity-50 ${
              sel
                ? `bg-gradient-to-r ${m.color} text-white border-transparent shadow-lg shadow-purple-900/30`
                : 'bg-zinc-900/80 border-zinc-800 text-zinc-400'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {m.label}
          </button>
        );
      })}
    </div>
  </div>
);
