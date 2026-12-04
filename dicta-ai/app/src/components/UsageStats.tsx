import React from 'react';
import { Clock, History, Type } from 'lucide-react';
import { DictationNote } from '../types';
import { timeSavedSeconds } from '../utils/stats';

/** Números do uso: palavras ditadas, tempo economizado e quantidade de ditados */
export const UsageStats: React.FC<{ notes: DictationNote[] }> = ({ notes }) => {
  const totalWords = notes.reduce((s, n) => s + (n.wordCount || 0), 0);
  const minutesSaved = Math.round(timeSavedSeconds(totalWords) / 60);
  return (
    <div className="grid grid-cols-3 gap-2">
      {[
        { icon: Type, v: totalWords.toLocaleString('pt-BR'), l: 'palavras ditadas' },
        { icon: Clock, v: `${minutesSaved} min`, l: 'economizados' },
        { icon: History, v: notes.length, l: 'ditados' },
      ].map((s, i) => (
        <div key={i} className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
          <s.icon className="w-4 h-4 text-purple-400 mx-auto mb-1" />
          <div className="text-sm font-bold text-white">{s.v}</div>
          <div className="text-[10px] text-zinc-500">{s.l}</div>
        </div>
      ))}
    </div>
  );
};
