import { useMemo, useState } from 'react';
import { Upload, Sparkles, X } from 'lucide-react';
import { BUCKET_LABEL, categoryLabel } from '../lib/categories';
import { brl0, dateBR, monthLabel, pct } from '../lib/format';
import { accountSummary, categoryTotals, monthlySeries, monthsIn, overview, topMerchants } from '../lib/summary';
import { pendingInstallments } from '../lib/advisor';
import { useStore } from '../store';
import { BalanceLine, BucketDonut, CategoryBars, MonthlyBars } from './Charts';
import { Button, Card, Note, Stat } from './ui';
import type { TabId } from '../App';

export function Dashboard({ go }: { go: (t: TabId) => void }) {
  const { data } = useStore();
  const months = useMemo(() => monthsIn(data.transactions), [data.transactions]);
  const [period, setPeriod] = useState<string>('all');
  const [picked, setAccount] = useState<string>('all');
  const accounts = useMemo(() => accountSummary(data.transactions), [data.transactions]);
  // Se a conta escolhida sumiu (lançamentos apagados), volta para todas
  const account = picked === 'all' || accounts.some(a => a.account === picked) ? picked : 'all';
  const base = useMemo(
    () => (account === 'all' ? data.transactions : data.transactions.filter(t => t.account === account)),
    [data.transactions, account],
  );
  const txs = useMemo(() => (period === 'all' ? base : base.filter(t => t.date.startsWith(period))), [base, period]);
  const ov = useMemo(() => overview(txs), [txs]);
  const series = useMemo(() => monthlySeries(base), [base]);
  const cats = useMemo(() => categoryTotals(txs).map(c => ({ label: categoryLabel(c.category), value: Math.round(c.total / ov.months) })), [txs, ov.months]);
  const merchants = useMemo(() => topMerchants(txs, 6), [txs]);
  const inst = useMemo(() => pendingInstallments(base), [base]);
  const gaps = accounts.filter(a => a.missing.length);

  if (!data.transactions.length) return <Welcome go={go} />;

  const buckets = (['essencial', 'estilo', 'futuro'] as const)
    .map(b => ({ label: BUCKET_LABEL[b], value: ov.avgByBucket[b] }))
    .filter(b => b.value > 0);
  const avgLabel = ov.months > 1 ? 'média por mês' : 'no mês';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[26px] text-ink">Seu painel</h1>
        <div className="flex flex-wrap items-center gap-3">
        {accounts.length > 1 && (
          <label className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
            Conta
            <select value={account} onChange={e => setAccount(e.target.value)} className="min-h-9 min-w-0 max-w-[60vw] rounded-lg border border-line bg-card px-2 text-[13.5px] text-ink sm:max-w-64">
              <option value="all">Todas ({accounts.length})</option>
              {accounts.map(a => <option key={a.account} value={a.account}>{a.account}</option>)}
            </select>
          </label>
        )}
        <label className="flex items-center gap-2 text-[13px] text-muted">
          Período
          <select value={period} onChange={e => setPeriod(e.target.value)} className="min-h-9 rounded-lg border border-line bg-card px-2 text-[13.5px] text-ink">
            <option value="all">Todos os meses ({months.length})</option>
            {[...months].reverse().map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
        </div>
      </div>

      {account !== 'all' && (
        <Note>
          Mostrando só <b>{account}</b>. Para a visão completa das suas finanças, volte para{' '}
          <button type="button" className="inline-flex items-center gap-1 font-semibold underline underline-offset-2" onClick={() => setAccount('all')}>
            todas as contas<X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </Note>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Receitas" value={brl0(ov.avgIncome)} hint={avgLabel} />
        <Stat label="Despesas" value={brl0(ov.avgExpense)} hint={avgLabel} />
        <Stat label="Saldo" value={brl0(ov.net / ov.months)} hint={ov.net >= 0 ? `sobra ${avgLabel}` : `falta ${avgLabel}`} tone={ov.net >= 0 ? 'good' : 'bad'} />
        <Stat label="Taxa de poupança" value={pct(ov.savingsRate)} hint="da renda não foi consumida" tone={ov.savingsRate >= 20 ? 'good' : ov.savingsRate < 0 ? 'bad' : 'neutral'} />
      </div>

      {ov.avgIncome === 0 && (
        <Note tone="warn">Nenhuma receita no período. Se você importou só a fatura do cartão, importe também o extrato da conta (onde cai o salário) ou informe sua renda na aba Orçamento.</Note>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Receitas x despesas" subtitle="Por mês, sem contar transferências entre suas contas nem pagamento de fatura">
          <MonthlyBars data={series} />
        </Card>
        <Card title="Saldo acumulado" subtitle="Quanto sobrou (ou faltou) somando os meses">
          <BalanceLine data={series} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card title="Para onde vai o dinheiro" subtitle={`Gasto ${avgLabel} por categoria`} className="lg:col-span-3">
          <CategoryBars data={cats} />
        </Card>
        <div className="space-y-4 lg:col-span-2">
          <Card title="Divisão do gasto" subtitle="Futuro = investir e quitar dívidas">
            <BucketDonut data={buckets} />
          </Card>
          <Card title="Onde você mais gasta" subtitle="Estabelecimentos no período">
            <ol className="space-y-2 text-[13.5px]">
              {merchants.map((m, i) => (
                <li key={m.name + i} className="flex items-baseline gap-2">
                  <span className="w-4 text-muted tabular">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{m.name}<span className="text-muted"> · {m.count}×</span></span>
                  <span className="tabular font-medium">{brl0(m.total)}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {accounts.length > 1 && account === 'all' && (
        <Card title="Por banco e cartão" subtitle="Tudo o que foi importado, sem contar transferências entre suas contas nem pagamento de fatura. Toque para ver só uma conta.">
          <ul className="divide-y divide-line">
            {accounts.map(a => (
              <li key={a.account}>
                <button type="button" onClick={() => setAccount(a.account)} className="grid w-full grid-cols-1 gap-x-4 gap-y-1 rounded-lg py-2.5 text-left text-[13.5px] hover:bg-paper sm:grid-cols-[1fr_auto_auto]">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{a.account}</span>
                    <span className="block text-[12.5px] text-muted">{a.count} lançamentos · {dateBR(a.first)} a {dateBR(a.last)}</span>
                  </span>
                  <span className="tabular text-good sm:text-right">{a.income > 0 ? `+ ${brl0(a.income)}` : ''}</span>
                  <span className="tabular text-ink sm:w-28 sm:text-right">− {brl0(a.expense)}</span>
                </button>
              </li>
            ))}
          </ul>
          {gaps.length > 0 && (
            <div className="mt-3">
              <Note tone="warn">
                Meses sem lançamentos importados:{' '}
                {gaps.map((a, i) => (
                  <span key={a.account}>{i > 0 && '; '}<b>{a.account}</b>: {a.missing.map(monthLabel).join(', ')}</span>
                ))}
                . Se você usou essas contas nesses meses, importe os arquivos que faltam para a análise não ficar incompleta.
              </Note>
            </div>
          )}
        </Card>
      )}

      {inst.items.length > 0 && (
        <Card title="Parcelas em andamento" subtitle={`${brl0(inst.monthly)} por mês já comprometidos · ${brl0(inst.remaining)} a pagar no total`}>
          <ul className="divide-y divide-line text-[13.5px]">
            {inst.items.map(i => (
              <li key={i.description + i.total} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate">{i.description}</span>
                <span className="shrink-0 text-muted tabular">{i.paid}/{i.total} · {brl0(i.amount)}/mês · faltam {brl0(i.amount * (i.total - i.paid))}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => go('organizador')}><Sparkles className="h-4 w-4" />Gerar plano com o organizador</Button>
        <Button variant="secondary" onClick={() => go('importar')}><Upload className="h-4 w-4" />Importar mais arquivos</Button>
      </div>
    </div>
  );
}

function Welcome({ go }: { go: (t: TabId) => void }) {
  const { dispatch } = useStore();
  const loadSample = async () => {
    const { sampleData } = await import('../lib/sample');
    const s = sampleData();
    dispatch({ type: 'addTransactions', txs: s.transactions });
    for (const goal of s.goals) dispatch({ type: 'upsertGoal', goal });
  };
  return (
    <div className="mx-auto max-w-2xl py-8 text-center sm:py-14">
      <p className="text-[13px] font-semibold uppercase tracking-wider text-brand">Organizador financeiro pessoal</p>
      <h1 className="mt-3 font-display text-[34px] leading-tight text-ink sm:text-[42px]">Mande o extrato. A gente organiza o resto.</h1>
      <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-muted">
        Envie o PDF ou a foto do extrato do banco ou da fatura do cartão. A IA lê os lançamentos, separa por categoria e monta um plano: quanto realocar, para onde e como chegar nos seus objetivos.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <Button onClick={() => go('importar')}><Upload className="h-4 w-4" />Importar extrato ou fatura</Button>
        <Button variant="secondary" onClick={loadSample}>Ver com dados de exemplo</Button>
      </div>
      <ol className="mx-auto mt-10 grid max-w-xl gap-3 text-left sm:grid-cols-3">
        {[
          ['1', 'Importe', 'PDF, foto, CSV ou OFX de qualquer banco ou cartão.'],
          ['2', 'Revise', 'Confira as categorias. O app aprende cada correção.'],
          ['3', 'Organize', 'Escolha um método e receba o plano de realocação.'],
        ].map(([n, t, d]) => (
          <li key={n} className="rounded-2xl border border-line bg-card p-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-soft text-[13px] font-bold text-brand">{n}</span>
            <p className="mt-2 font-semibold">{t}</p>
            <p className="mt-0.5 text-[13px] text-muted">{d}</p>
          </li>
        ))}
      </ol>
      <p className="mt-8 text-[12.5px] text-muted">Seus dados ficam só neste aparelho. O arquivo é enviado à IA apenas para leitura e não é guardado.</p>
    </div>
  );
}
