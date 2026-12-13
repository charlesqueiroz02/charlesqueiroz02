import { useEffect, useMemo, useRef, useState } from 'react';
import { daysSince, markBackedUp, persistenceStatus, saveBackup, useBackupState, type Persistence } from '../lib/backup';
import { Download, Plus, Search, Trash2, Upload } from 'lucide-react';
import { CATEGORIES, categoryLabel, isCategoryId, type CategoryId } from '../lib/categories';
import { guessCategory } from '../lib/categorize';
import { brl, dateBR, monthLabel, round2, uid } from '../lib/format';
import { monthsIn } from '../lib/summary';
import type { AppData } from '../lib/types';
import { useStore } from '../store';
import { Button, Card, Field, Note, inputCls } from './ui';

const PAGE = 100;

export function Transactions() {
  const { data, dispatch } = useStore();
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('all');
  const [cat, setCat] = useState<'all' | CategoryId>('all');
  const [account, setAccount] = useState('all');
  const accounts = useMemo(() => Array.from(new Set(data.transactions.map(t => t.account))).sort((a, b) => a.localeCompare(b, 'pt-BR')), [data.transactions]);
  const [limit, setLimit] = useState(PAGE);
  const [learnedMsg, setLearnedMsg] = useState('');
  const months = useMemo(() => monthsIn(data.transactions).reverse(), [data.transactions]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.transactions
      .filter(t => (month === 'all' || t.date.startsWith(month)) && (cat === 'all' || t.category === cat) && (account === 'all' || t.account === account) && (!needle || t.description.toLowerCase().includes(needle)))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.transactions, q, month, cat, account]);

  const total = list.reduce((s, t) => s + t.amount, 0);

  const recategorize = (id: string, category: CategoryId) => {
    const t = data.transactions.find(x => x.id === id);
    dispatch({ type: 'recategorize', id, category, applyToSimilar: true });
    if (t) setLearnedMsg(`Pronto: “${t.description}” e lançamentos parecidos agora são ${categoryLabel(category)}. Próximas importações também.`);
  };

  return (
    <div className="space-y-4">
      <h1 className="font-display text-[26px] text-ink">Lançamentos</h1>

      <Card>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <input className={`${inputCls} pl-9`} placeholder="Buscar descrição" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar descrição" />
          </label>
          <select className={inputCls} value={month} onChange={e => setMonth(e.target.value)} aria-label="Mês">
            <option value="all">Todos os meses</option>
            {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <select className={inputCls} value={cat} onChange={e => setCat(e.target.value as CategoryId | 'all')} aria-label="Categoria">
            <option value="all">Todas as categorias</option>
            {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          {accounts.length > 1 && (
            <select className={inputCls} value={account} onChange={e => setAccount(e.target.value)} aria-label="Banco ou cartão">
              <option value="all">Todos os bancos e cartões</option>
              {accounts.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
        </div>
        <p className="mt-3 text-[13px] text-muted">
          {list.length} lançamentos · saldo do filtro <b className={total >= 0 ? 'text-good' : 'text-bad'}>{brl(total)}</b>
        </p>
        {learnedMsg && <div className="mt-3"><Note tone="good">{learnedMsg}</Note></div>}

        <ul className="mt-3 divide-y divide-line">
          {list.slice(0, limit).map(t => (
            /* Celular: descrição | valor  /  categoria | apagar. Tela larga: tudo em uma linha. */
            <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_190px_7.5rem_auto]">
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium">{t.description}</p>
                <p className="truncate text-[12px] text-muted">{dateBR(t.date)} · {t.account}{t.installment ? ` · parcela ${t.installment}` : ''}</p>
              </div>
              <span className={`text-right text-[14px] font-semibold whitespace-nowrap tabular sm:order-3 ${t.amount > 0 ? 'text-good' : ''}`}>{t.amount > 0 ? '+' : '−'} {brl(Math.abs(t.amount))}</span>
              <select
                value={t.category}
                onChange={e => recategorize(t.id, e.target.value as CategoryId)}
                className="min-h-9 w-full min-w-0 rounded-lg border border-line bg-card px-1.5 text-[13px] sm:order-2"
                aria-label={`Categoria de ${t.description}`}
              >
                {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <button type="button" onClick={() => dispatch({ type: 'deleteTransactions', ids: [t.id] })} className="flex h-9 w-9 items-center justify-center justify-self-end text-muted hover:text-bad sm:order-4" aria-label={`Apagar ${t.description}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        {list.length > limit && <Button variant="ghost" className="mt-2 w-full" onClick={() => setLimit(l => l + PAGE)}>Mostrar mais</Button>}
        {!list.length && <p className="py-6 text-center text-[14px] text-muted">Nenhum lançamento encontrado.</p>}
      </Card>

      <ManualEntry />
      <DataTools />
    </div>
  );
}

function ManualEntry() {
  const { dispatch } = useStore();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [value, setValue] = useState('');
  const [kind, setKind] = useState<'saida' | 'entrada'>('saida');
  const [category, setCategory] = useState<CategoryId | ''>('');

  const add = () => {
    const n = Number(value.replace(/\./g, '').replace(',', '.'));
    if (!description.trim() || !Number.isFinite(n) || n <= 0) return;
    const amount = round2(kind === 'saida' ? -n : n);
    dispatch({
      type: 'addTransactions',
      txs: [{ id: uid(), date, description: description.trim().slice(0, 120), amount, category: category || guessCategory(description, amount), account: 'Manual', source: 'manual' }],
    });
    setDescription('');
    setValue('');
    setCategory('');
  };

  return (
    <Card title="Adicionar à mão" subtitle="Para gastos em dinheiro ou o que não veio no extrato">
      <div className="grid gap-3 sm:grid-cols-6">
        <Field label="Data"><input type="date" className={inputCls} value={date} onChange={e => setDate(e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Descrição"><input className={inputCls} value={description} onChange={e => setDescription(e.target.value)} maxLength={120} placeholder="Ex.: Feira" /></Field></div>
        <Field label="Valor (R$)"><input inputMode="decimal" className={inputCls} value={value} onChange={e => setValue(e.target.value)} placeholder="0,00" /></Field>
        <Field label="Tipo">
          <select className={inputCls} value={kind} onChange={e => setKind(e.target.value as 'saida' | 'entrada')}>
            <option value="saida">Saída</option>
            <option value="entrada">Entrada</option>
          </select>
        </Field>
        <Field label="Categoria">
          <select className={inputCls} value={category} onChange={e => setCategory(isCategoryId(e.target.value) ? e.target.value : '')}>
            <option value="">Automática</option>
            {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
      </div>
      <Button className="mt-3" onClick={add}><Plus className="h-4 w-4" />Adicionar</Button>
    </Card>
  );
}

function DataTools() {
  const { data, dispatch } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);

  const backup = useBackupState();
  const [persist, setPersist] = useState<Persistence | null>(null);
  useEffect(() => { persistenceStatus().then(setPersist); }, [data]);
  const exportJson = async () => {
    const r = await saveBackup(data);
    if (r !== 'cancelado') setMsg({ tone: 'good', text: r === 'compartilhado' ? 'Backup enviado. Guarde no Drive ou no seu e-mail.' : 'Backup baixado (pasta Downloads). Guarde uma cópia no Drive ou no e-mail.' });
  };
  const ago = daysSince(backup.backupAt);
  const exportCsv = () => {
    const head = 'data;descricao;categoria;valor;conta;parcela';
    const lines = data.transactions.map(t => [t.date, `"${t.description.replace(/"/g, '""')}"`, categoryLabel(t.category), t.amount.toFixed(2).replace('.', ','), `"${t.account}"`, t.installment ?? ''].join(';'));
    download('organiza-ai-lancamentos.csv', '﻿' + [head, ...lines].join('\n'), 'text/csv');
  };
  const importJson = async (file: File) => {
    try {
      const d = JSON.parse(await file.text()) as AppData;
      if (!Array.isArray(d.transactions) || !d.settings) throw new Error();
      dispatch({ type: 'replaceAll', data: { version: 1, transactions: d.transactions, goals: d.goals ?? [], settings: d.settings, rules: d.rules ?? [], connections: Array.isArray(d.connections) ? d.connections : data.connections } });
      setMsg({ tone: 'good', text: `Backup restaurado: ${d.transactions.length} lançamentos.` });
      // O que acabou de ser restaurado já está num arquivo de backup
      setTimeout(() => markBackedUp(), 100);
    } catch {
      setMsg({ tone: 'bad', text: 'Arquivo de backup inválido.' });
    }
  };

  return (
    <Card title="Seus dados" subtitle="Tudo fica salvo só neste navegador. Faça backup para levar a outro aparelho.">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={exportJson}><Download className="h-4 w-4" />Backup (JSON)</Button>
        <Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" />Planilha (CSV)</Button>
        <Button variant="secondary" onClick={() => input.current?.click()}><Upload className="h-4 w-4" />Restaurar backup</Button>
        <Button variant="danger" onClick={() => { if (confirm('Apagar todos os lançamentos, objetivos e configurações deste aparelho?')) dispatch({ type: 'clear' }); }}>
          <Trash2 className="h-4 w-4" />Apagar tudo
        </Button>
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ''; }} />
      </div>
      {msg && <div className="mt-3"><Note tone={msg.tone}>{msg.text}</Note></div>}
      <ul className="mt-3 space-y-1 text-[12.5px] text-muted">
        <li>
          Último backup:{' '}
          <b className={ago === null || ago >= 7 ? 'text-warn' : 'text-good'}>
            {ago === null ? 'nunca' : ago === 0 ? 'hoje' : ago === 1 ? 'ontem' : `há ${ago} dias`}
          </b>
          {backup.changedAt > backup.backupAt && ago !== null && ' (houve mudanças depois dele)'}
        </li>
        {persist && persist !== 'indisponivel' && (
          <li>
            Proteção contra limpeza automática:{' '}
            {persist === 'ativa' ? <b className="text-good">ativa</b> : <><b className="text-warn">não concedida</b> pelo navegador. Instalar o app costuma ativá-la.</>}
            {' '}Limpar os dados do navegador manualmente ainda apaga tudo.
          </li>
        )}
      </ul>
      {data.rules.length > 0 && <p className="mt-3 text-[12.5px] text-muted">O app já aprendeu {data.rules.length} {data.rules.length === 1 ? 'regra' : 'regras'} de categoria com as suas correções.</p>}
    </Card>
  );
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
