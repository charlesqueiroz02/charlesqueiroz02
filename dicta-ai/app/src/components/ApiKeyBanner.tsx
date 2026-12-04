import React from 'react';
import { KeyRound } from 'lucide-react';

/** Convite para configurar a chave da IA (aparece enquanto não há chave) */
export const ApiKeyBanner: React.FC<{ onOpen: () => void }> = ({ onOpen }) => (
  <button
    onClick={onOpen}
    className="w-full p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-3 text-left"
  >
    <KeyRound className="w-5 h-5 text-amber-400 shrink-0" />
    <div className="flex-1">
      <div className="text-sm font-semibold text-amber-200">Configure a IA em 1 minuto</div>
      <div className="text-xs text-amber-200/70">Cole sua chave gratuita do Google Gemini para ativar o ditado.</div>
    </div>
    <span className="text-xs font-bold text-amber-300">Configurar ›</span>
  </button>
);
