import { useRef, useState } from 'react';

/** Aviso curto na parte de baixo da tela; um aviso novo cancela o timer do anterior */
export function useToast(durationMs = 2200) {
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = (msg: string) => {
    clearTimeout(timer.current);
    setToast(msg);
    timer.current = setTimeout(() => setToast(null), durationMs);
  };

  return { toast, showToast };
}
