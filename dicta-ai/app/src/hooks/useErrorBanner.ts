import { useState } from 'react';
import { GeminiError } from '../lib/ai/client';

/** Estado do aviso de erro do topo da tela e se ele oferece "Tentar novamente" */
export function useErrorBanner() {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [micDenied, setMicDenied] = useState(false);

  const fail = (err: unknown, retryable: boolean) => {
    setErrorMessage(err instanceof Error && err.message ? err.message : 'Algo deu errado.');
    // Erro "fatal" (chave inválida, fala não entendida…) não melhora repetindo
    setCanRetry(retryable && !(err instanceof GeminiError && err.fatal));
  };

  const clearError = () => setErrorMessage(null);

  return { errorMessage, canRetry, micDenied, setMicDenied, setCanRetry, fail, clearError };
}

export type ErrorBanner = ReturnType<typeof useErrorBanner>;
