import React from 'react';

/** Aviso curto: visível na tela e anunciado por leitores de tela */
export const Toast: React.FC<{ message: string | null }> = ({ message }) => (
  <>
    {/* Região fixa: leitores de tela anunciam cada novo aviso */}
    <div role="status" aria-live="polite" className="sr-only">
      {message}
    </div>
    {message && (
      <div aria-hidden="true" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-full bg-zinc-800 border border-zinc-700 text-sm text-white shadow-2xl max-w-[90vw] truncate">
        {message}
      </div>
    )}
  </>
);
