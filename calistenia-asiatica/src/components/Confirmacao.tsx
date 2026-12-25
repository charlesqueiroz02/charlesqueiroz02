import { useEffect, useState } from 'react';

/**
 * Diálogo de confirmação próprio do app. O confirm() do navegador é bloqueado em
 * várias WebViews e páginas incorporadas, então não dá para depender dele.
 */
type Pedido = { mensagem: string; ok: string; responder: (v: boolean) => void };
let abrir: ((p: Pedido) => void) | null = null;

export function confirmar(mensagem: string, ok = 'Confirmar'): Promise<boolean> {
  return new Promise((responder) => {
    if (abrir) abrir({ mensagem, ok, responder });
    else responder(true);
  });
}

export function Confirmacao() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  useEffect(() => {
    abrir = setPedido;
    return () => {
      abrir = null;
    };
  }, []);
  if (!pedido) return null;
  const fechar = (v: boolean) => {
    pedido.responder(v);
    setPedido(null);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" onClick={() => fechar(false)}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-sm rounded-3xl bg-[var(--cartao)] p-5 text-[var(--tinta)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-[17px] font-semibold leading-snug">{pedido.mensagem}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={() => fechar(false)} className="rounded-2xl border border-[var(--linha)] py-3 font-bold">
            Cancelar
          </button>
          <button onClick={() => fechar(true)} className="rounded-2xl bg-[var(--vermelho)] py-3 font-bold text-white">
            {pedido.ok}
          </button>
        </div>
      </div>
    </div>
  );
}
