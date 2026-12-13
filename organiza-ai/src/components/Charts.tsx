import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSyncExternalStore } from 'react';
import { useChartColors, type ChartColors } from '../lib/chartTheme';

/** true em telas estreitas (celular): eixos e rótulos mais compactos. */
function useNarrow() {
  return useSyncExternalStore(
    cb => { const m = window.matchMedia('(max-width: 639px)'); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia('(max-width: 639px)').matches,
    () => false,
  );
}
import { brl, brl0, monthLabel, pct } from '../lib/format';
import type { MonthPoint } from '../lib/summary';

const axisOf = (c: ChartColors) => ({ stroke: c.grid, tick: { fill: c.muted, fontSize: 12 }, tickLine: false }) as const;
const compact = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : String(Math.round(v)));

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-xl border border-line bg-card px-3 py-2 text-[12.5px] shadow-lg">
      <p className="mb-1 font-semibold text-ink">{title}</p>
      {rows.map(r => (
        <p key={r.label} className="flex items-center gap-2 text-muted">
          {r.color && <span className="h-2.5 w-2.5 rounded-sm" style={{ background: r.color }} />}
          <span>{r.label}</span>
          <span className="ml-auto pl-3 font-semibold text-ink tabular">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
      {items.map(i => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Receitas x despesas por mês (barras agrupadas). */
export function MonthlyBars({ data }: { data: MonthPoint[] }) {
  const c = useChartColors();
  const axis = axisOf(c);
  return (
    <div>
      <Legend items={[{ label: 'Receitas', color: c.series[0] }, { label: 'Despesas', color: c.series[1] }]} />
      <div className="h-64" role="img" aria-label="Gráfico de receitas e despesas por mês">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
            <YAxis tickFormatter={compact} {...axis} axisLine={false} width={56} />
            <Tooltip
              cursor={{ fill: c.cursor }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={monthLabel(String(label))}
                    rows={[
                      { label: 'Receitas', value: brl(Number(payload[0]?.payload.income)), color: c.series[0] },
                      { label: 'Despesas', value: brl(Number(payload[0]?.payload.expense)), color: c.series[1] },
                      { label: 'Saldo', value: brl(Number(payload[0]?.payload.net)) },
                    ]}
                  />
                ) : null
              }
            />
            <Bar dataKey="income" name="Receitas" fill={c.series[0]} radius={[4, 4, 0, 0]} maxBarSize={36} />
            <Bar dataKey="expense" name="Despesas" fill={c.series[1]} radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Saldo acumulado mês a mês (quanto sobrou somando os meses). */
export function BalanceLine({ data }: { data: MonthPoint[] }) {
  const c = useChartColors();
  const axis = axisOf(c);
  let acc = 0;
  const points = data.map(p => ({ month: p.month, value: (acc += p.net) }));
  return (
    <div className="h-56" role="img" aria-label="Gráfico do saldo acumulado">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 12, right: 12, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
          <YAxis tickFormatter={compact} {...axis} axisLine={false} width={56} />
          <ReferenceLine y={0} stroke={c.muted} strokeDasharray="3 3" />
          <Tooltip
            cursor={{ stroke: c.muted, strokeDasharray: '3 3' }}
            content={({ active, payload, label }) =>
              active && payload?.length ? <TooltipBox title={monthLabel(String(label))} rows={[{ label: 'Saldo acumulado', value: brl(Number(payload[0].value)) }]} /> : null
            }
          />
          <Line isAnimationActive={false} type="monotone" dataKey="value" stroke={c.series[0]} strokeWidth={2} dot={{ r: 4, fill: c.series[0], stroke: c.surface, strokeWidth: 2 }} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Gasto médio por categoria (barras horizontais, do maior para o menor). */
export function CategoryBars({ data }: { data: { label: string; value: number }[] }) {
  const c = useChartColors();
  const axis = axisOf(c);
  const narrow = useNarrow();
  const height = Math.max(160, data.length * (narrow ? 32 : 34) + 16);
  return (
    <div style={{ height }} role="img" aria-label="Gráfico de gastos por categoria">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: narrow ? 64 : 72, left: 0, bottom: 0 }} barCategoryGap={6}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={narrow ? 108 : 150} tick={{ fill: c.ink, fontSize: narrow ? 11.5 : 12.5 }} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: c.cursor }}
            content={({ active, payload }) =>
              active && payload?.length ? <TooltipBox title={String(payload[0].payload.label)} rows={[{ label: 'Média por mês', value: brl(Number(payload[0].value)) }]} /> : null
            }
          />
          <Bar
            dataKey="value"
            isAnimationActive={false}
            fill={c.series[0]}
            radius={[0, 4, 4, 0]}
            maxBarSize={22}
            label={{ position: 'right', fill: c.ink, fontSize: 12, formatter: (v: unknown) => brl0(Number(v)) }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Divisão do gasto em grupos (até 3 fatias), com tabela de valores ao lado. */
export function BucketDonut({ data }: { data: { label: string; value: number }[] }) {
  const c = useChartColors();
  const axis = axisOf(c);
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    // Lado a lado só quando o próprio cartão é largo (container query), não a tela
    <div className="@container"><div className="flex flex-col items-center gap-4 @sm:flex-row">
      <div className="h-44 w-44 shrink-0" role="img" aria-label="Gráfico de rosca com a divisão do gasto por grupo">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="100%" paddingAngle={1.5} stroke={c.surface} strokeWidth={2} isAnimationActive={false}>
              {data.map((_, i) => <Cell key={i} fill={c.series[i % c.series.length]} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => (active && payload?.length ? <TooltipBox title={String(payload[0].name)} rows={[{ label: 'Por mês', value: brl(Number(payload[0].value)) }, { label: 'Do total', value: pct((Number(payload[0].value) / total) * 100) }]} /> : null)} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <table className="w-full text-[13.5px]">
        <tbody>
          {data.map((d, i) => (
            <tr key={d.label} className="border-b border-line last:border-0">
              <td className="py-2 pr-2">
                <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c.series[i % c.series.length] }} />{d.label}</span>
              </td>
              <td className="whitespace-nowrap py-2 pl-2 text-right tabular">{brl0(d.value)}</td>
              <td className="w-14 whitespace-nowrap py-2 pl-2 text-right text-muted tabular">{pct((d.value / total) * 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div></div>
  );
}

/** Ideal do método x real (barras agrupadas por grupo). */
export function PlanVsReal({ data }: { data: { label: string; ideal: number; real: number }[] }) {
  const c = useChartColors();
  const axis = axisOf(c);
  return (
    <div>
      <Legend items={[{ label: 'Ideal pelo método', color: c.series[0] }, { label: 'Seu real', color: c.series[1] }]} />
      <div className="h-60" role="img" aria-label="Gráfico comparando o ideal do método com o seu gasto real">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="30%" margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="label" {...axis} interval={0} tick={{ fill: c.muted, fontSize: 11.5 }} />
            <YAxis tickFormatter={compact} {...axis} axisLine={false} width={56} />
            <Tooltip
              cursor={{ fill: c.cursor }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipBox title={String(label)} rows={[
                    { label: 'Ideal', value: brl(Number(payload[0]?.payload.ideal)), color: c.series[0] },
                    { label: 'Real', value: brl(Number(payload[0]?.payload.real)), color: c.series[1] },
                  ]} />
                ) : null
              }
            />
            <Bar dataKey="ideal" fill={c.series[0]} radius={[4, 4, 0, 0]} maxBarSize={40} />
            <Bar dataKey="real" fill={c.series[1]} radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
