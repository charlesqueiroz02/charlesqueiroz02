import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

export function Card({ title, subtitle, action, children, className = '' }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-card p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-52">
            {title && <h2 className="text-[15px] font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'neutral' }: { label: string; value: string; hint?: string; tone?: 'neutral' | 'good' | 'bad' }) {
  const color = tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-ink';
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <p className="text-[12px] font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 font-display text-[28px] leading-tight tabular ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-50',
  secondary: 'border border-line bg-card text-ink hover:bg-paper disabled:opacity-50',
  ghost: 'text-brand hover:bg-brand-soft disabled:opacity-50',
  danger: 'border border-line bg-card text-bad hover:bg-bad-soft',
};

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-semibold transition-colors ${VARIANTS[variant]} ${className}`}
    />
  );
}

const NOTE = {
  info: { cls: 'bg-brand-soft text-brand-dark', Icon: Info },
  good: { cls: 'bg-good-soft text-good', Icon: CheckCircle2 },
  warn: { cls: 'bg-warn-soft text-warn', Icon: AlertTriangle },
  bad: { cls: 'bg-bad-soft text-bad', Icon: XCircle },
};

/** Aviso com ícone + texto (estado nunca só pela cor). */
export function Note({ tone = 'info', children }: { tone?: keyof typeof NOTE; children: ReactNode }) {
  const { cls, Icon } = NOTE[tone];
  return (
    <div className={`flex gap-2.5 rounded-xl px-3.5 py-3 text-[13.5px] leading-relaxed ${cls}`} role={tone === 'bad' ? 'alert' : undefined}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full min-h-10 rounded-xl border border-line bg-card px-3 text-[14px] text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none';

/** Barra de progresso com o número escrito ao lado. */
export function Progress({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'bad' }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${tone === 'bad' ? 'bg-bad' : 'bg-brand'}`} style={{ width: `${v}%` }} />
    </div>
  );
}
