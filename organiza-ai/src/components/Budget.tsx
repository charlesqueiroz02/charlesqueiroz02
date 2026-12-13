import { useMemo } from 'react';
import { ArrowRight, CheckCircle2, AlertTriangle } from 'lucide-react';
import { categoryLabel, type CategoryId } from '../lib/categories';
import { brl0 } from '../lib/format';
import { METHODS, evaluateMethod, proposeReallocations, suggestEnvelopes } from '../lib/methods';
import { overview } from '../lib/summary';
import type { MethodId } from '../lib/types';
import { useStore } from '../store';
import { PlanVsReal } from './Charts';
import { Button, Card, Field, Note, Progress, inputCls } from './ui';

export function Budget() {
  const { data, dispatch } = useStore();
  const { settings } = data;
  const ov = useMemo(() => overview(data.transactions), [data.transactions]);
  const result = useMemo(() => evaluateMethod(ov, settings), [ov, settings]);
  const moves = useMemo(() => proposeReallocations(result, ov, data.goals), [result, ov, data.goals]);
  const envelopeMode = settings.method === 'envelopes' || settings.method === 'base-zero';
  const set = (patch: Partial<typeof settings>) => dispatch({ type: 'settings', patch });

  return (
    <div className="space-y-4">
      <h1 className="font-display text-[26px] text-ink">Orçamento</h1>

      <Card title="Método de organização" subtitle="Escolha como quer dividir sua renda. Dá para trocar quando quiser.">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5" role="radiogroup" aria-label="Método">
          {(Object.keys(METHODS) as MethodId[]).map(id => {
            const active = settings.method === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set({ method: id })}
                className={`rounded-xl border p-3 text-left transition-colors ${active ? 'border-brand bg-brand-soft' : 'border-line bg-card hover:bg-paper'}`}
              >
                <p className="text-[14px] font-semibold">{METHODS[id].name}</p>
                <p className="mt-0.5 text-[12.5px] text-muted">{METHODS[id].short}</p>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[13.5px] leading-relaxed text-muted">{METHODS[settings.method].how}</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Renda mensal (R$)" hint={`Deixe 0 para usar a média importada (${brl0(ov.avgIncome)}).`}>
            <input type="number" min={0} step={50} className={inputCls} value={settings.monthlyIncome || ''} placeholder="0" onChange={e => set({ monthlyIncome: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
          {settings.method === 'pague-se-primeiro' && (
            <Field label="Quanto separar primeiro (%)" hint="Comece com 10% a 15% e aumente a cada aumento de salário.">
              <input type="number" min={1} max={80} className={inputCls} value={settings.payYourselfPct} onChange={e => set({ payYourselfPct: Math.min(80, Math.max(1, Number(e.target.value) || 15)) })} />
            </Field>
          )}
        </div>
      </Card>

      {result.income <= 0 ? (
        <Note tone="warn">Informe sua renda mensal acima (ou importe o extrato onde cai o salário) para calcular o orçamento.</Note>
      ) : (
        <>
          {!envelopeMode && (
            <Card title="Ideal x real" subtitle={`Média mensal com renda de ${brl0(result.income)}`}>
              <PlanVsReal data={result.groups.map(g => ({ label: `${g.label} (${g.pct}%)`, ideal: g.target, real: g.actual }))} />
              {groupList()}
            </Card>
          )}

          {envelopeMode && envelopes()}

          <Card title="Realocações sugeridas" subtitle="Calculadas pelo app a partir do método. Para um plano comentado, use o Organizador IA.">
            {moves.length ? (
              <ul className="space-y-2">
                {moves.map((m, i) => (
                  <li key={i} className="rounded-xl border border-line p-3">
                    <p className="flex flex-wrap items-center gap-x-2 text-[14px] font-semibold">
                      {m.from} <ArrowRight className="h-4 w-4 text-brand" aria-label="para" /> {m.to}
                      <span className="ml-auto font-display text-[18px] text-brand tabular">{brl0(m.amount)}/mês</span>
                    </p>
                    <p className="mt-1 text-[12.5px] text-muted">{m.reason}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <Note tone="good">Seu orçamento está dentro do método e não sobra dinheiro parado. Continue assim!</Note>
            )}
          </Card>
        </>
      )}
    </div>
  );

  function groupList() {
    return (
      <ul className="mt-4 space-y-3">
        {result.groups.map(g => {
          const ok = g.isSpending ? g.actual <= g.target + 1 : g.actual + 1 >= g.target;
          const ratio = g.target > 0 ? (g.actual / g.target) * 100 : 0;
          return (
            <li key={g.key}>
              <div className="mb-1 flex items-center gap-2 text-[13.5px]">
                {ok ? <CheckCircle2 className="h-4 w-4 text-good" aria-hidden /> : <AlertTriangle className="h-4 w-4 text-warn" aria-hidden />}
                <span className="font-medium">{g.label}</span>
                <span className="ml-auto tabular text-muted">{brl0(g.actual)} de {brl0(g.target)}</span>
              </div>
              <Progress value={ratio} tone={ok ? 'brand' : 'bad'} />
              <p className="mt-1 text-[12px] text-muted">
                {ok
                  ? g.isSpending ? 'Dentro do limite.' : 'Meta mínima atingida.'
                  : g.isSpending ? `Passou ${brl0(g.actual - g.target)} do limite.` : `Faltam ${brl0(g.target - g.actual)} para o mínimo.`}
              </p>
            </li>
          );
        })}
      </ul>
    );
  }

  function envelopes() {
    const suggested = suggestEnvelopes(ov);
    const env = { ...suggested, ...settings.envelopes };
    return (
      <Card
        title={settings.method === 'base-zero' ? 'Plano base zero' : 'Envelopes por categoria'}
        subtitle="Limite mensal de cada categoria. Os valores iniciais são sua média, com 15% a menos no estilo de vida."
        action={<Button variant="ghost" onClick={() => set({ envelopes: {} })}>Restaurar sugestão</Button>}
      >
        {result.unassigned !== undefined && (
          <div className="mb-3">
            <Note tone={Math.abs(result.unassigned) < 1 ? 'good' : result.unassigned > 0 ? 'info' : 'bad'}>
              {Math.abs(result.unassigned) < 1
                ? 'Cada real da sua renda tem destino. Orçamento base zero fechado!'
                : result.unassigned > 0
                  ? `Ainda faltam ${brl0(result.unassigned)} sem destino. Aumente o envelope “Investimentos” ou leve para um objetivo.`
                  : `O plano passa da renda em ${brl0(-result.unassigned)}. Reduza algum envelope.`}
            </Note>
          </div>
        )}
        <ul className="divide-y divide-line">
          {result.groups.map(g => {
            const over = g.isSpending && g.actual > g.target + 1;
            return (
              <li key={g.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2.5 sm:grid-cols-[1fr_140px_120px]">
                <div>
                  <p className="text-[14px] font-medium">{categoryLabel(g.key as CategoryId)}</p>
                  <p className={`text-[12px] ${over ? 'text-bad' : 'text-muted'}`}>
                    {over ? '▲ ' : ''}gasto médio {brl0(g.actual)}{over ? ` · ${brl0(g.actual - g.target)} acima` : ''}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  step={10}
                  className={`${inputCls} text-right`}
                  value={env[g.key as CategoryId] ?? 0}
                  onChange={e => set({ envelopes: { ...settings.envelopes, [g.key]: Math.max(0, Number(e.target.value) || 0) } })}
                  aria-label={`Limite de ${categoryLabel(g.key as CategoryId)}`}
                />
                <div className="col-span-2 sm:col-span-1"><Progress value={g.target > 0 ? (g.actual / g.target) * 100 : 0} tone={over ? 'bad' : 'brand'} /></div>
              </li>
            );
          })}
        </ul>
      </Card>
    );
  }
}
