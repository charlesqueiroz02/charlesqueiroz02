import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink border-accent hover:brightness-110',
  secondary: 'bg-surface text-ink border-line hover:bg-surface-2',
  ghost: 'bg-transparent text-ink border-transparent hover:bg-surface-2',
  danger: 'bg-surface text-danger border-line hover:bg-surface-2',
};

export function Button({
  variant = 'secondary',
  icon,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: ReactNode }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-[3rem] items-center justify-center gap-2 rounded-2xl border-2 px-4 py-2 font-bold transition active:scale-[0.98] disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function TopBar({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/95 backdrop-blur pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-2xl items-center gap-2 px-3 py-2">
        {onBack && (
          <Button variant="ghost" onClick={onBack} aria-label="Voltar para o início" className="px-3">
            <span aria-hidden className="text-xl leading-none">←</span>
            <span className="text-base">Início</span>
          </Button>
        )}
        <h1 tabIndex={-1} data-autofocus className="flex-1 truncate text-lg font-bold outline-none">
          {title}
        </h1>
        {right}
      </div>
    </header>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-3">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-7 w-7 shrink-0 cursor-pointer accent-[var(--accent)]"
      />
      <span>
        <span className="block font-bold">{label}</span>
        {hint && <span className="block text-base text-muted">{hint}</span>}
      </span>
    </label>
  );
}
