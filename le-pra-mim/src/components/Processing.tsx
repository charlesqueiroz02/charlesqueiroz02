import { Button } from './ui';

export default function Processing({ stage, pct, onCancel }: { stage: string; pct: number; onCancel: () => void }) {
  const value = Math.round(Math.max(0, Math.min(1, pct)) * 100);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 px-6 text-center">
      <div aria-hidden className="h-16 w-16 animate-spin rounded-full border-[6px] border-accent-soft border-t-accent" />
      <h1 tabIndex={-1} data-autofocus className="text-2xl font-bold outline-none" aria-live="polite">
        {stage}…
      </h1>
      <div
        role="progressbar"
        aria-label="Progresso da leitura"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-4 w-full overflow-hidden rounded-full bg-surface-2"
      >
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${value}%` }} />
      </div>
      <p className="text-muted">Tudo acontece neste aparelho. A primeira leitura pode levar alguns segundos a mais.</p>
      <Button onClick={onCancel}>Cancelar</Button>
    </main>
  );
}
