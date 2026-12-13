import { useEffect, useRef, useState } from 'react';
import { Camera, FileUp, Loader2, Trash2 } from 'lucide-react';
import { CATEGORIES, type CategoryId } from '../lib/categories';
import { applyRules } from '../lib/categorize';
import { AI_REASON_TEXT, type AiReason } from '../lib/aiStatus';
import { parseCsv, parseOfx } from '../lib/fileParsers';
import { fileKind, readText, toUpload } from '../lib/fileUpload';
import { takeSharedFiles } from '../lib/pwa';
import { brl, dateBR } from '../lib/format';
import { markDuplicates, sanitize } from '../lib/transactions';
import type { Transaction } from '../lib/types';
import { useStore } from '../store';
import { Button, Card, Field, Note, inputCls } from './ui';
import { OpenFinance } from './OpenFinance';
import type { TabId } from '../App';

type Row = Transaction & { duplicate: boolean; keep: boolean };
type FileStatus = { name: string; state: 'lendo' | 'ok' | 'erro'; message?: string };

export function Importer({ go }: { go: (t: TabId) => void }) {
  const { data, dispatch } = useStore();
  const [rows, setRows] = useState<Row[]>([]);
  const [files, setFiles] = useState<FileStatus[]>([]);
  const [account, setAccount] = useState('');
  const [hint, setHint] = useState('');
  const [invertCsv, setInvertCsv] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const busy = files.some(f => f.state === 'lendo');

  const setStatus = (name: string, patch: Partial<FileStatus>) => setFiles(fs => fs.map(f => (f.name === name ? { ...f, ...patch } : f)));

  async function readOne(file: File): Promise<Transaction[]> {
    const kind = fileKind(file);
    const label = account.trim();
    if (kind === 'csv' || kind === 'ofx') {
      const text = await readText(file);
      const raw = kind === 'ofx' ? parseOfx(text) : parseCsv(text, invertCsv);
      if (!raw.length) throw new Error('Não encontrei colunas de data e valor. Confira se o arquivo é o extrato exportado pelo banco.');
      return sanitize(raw, { account: label || file.name.replace(/\.\w+$/, ''), source: 'csv', rules: data.rules });
    }
    if (kind === 'desconhecido') throw new Error('Formato não aceito. Use PDF, foto (JPG/PNG), CSV ou OFX.');
    if (!navigator.onLine) throw new Error('Sem internet: PDF e foto precisam da IA. CSV e OFX funcionam offline.');
    const upload = await toUpload(file);
    let res: Response;
    try {
      res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...upload, account: label, hint }),
      });
    } catch {
      throw new Error('Não consegui falar com o servidor. Confira a internet e tente de novo.');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason = body?.aiStatus?.reason as Exclude<AiReason, 'ok'> | undefined;
      const info = reason ? AI_REASON_TEXT[reason] : null;
      throw new Error([body?.error, info?.title, info?.fix, body?.aiStatus?.detail].filter(Boolean).join(' '));
    }
    const txs = (body.transactions ?? []) as Transaction[];
    if (!txs.length) throw new Error('A IA não encontrou lançamentos neste arquivo. Confira se é um extrato ou fatura legível.');
    // As regras que você ensinou valem mais que o palpite da IA
    return txs.map(t => applyRules(t, data.rules));
  }

  async function handleFiles(list: FileList | File[]) {
    const arr = Array.from(list).slice(0, 10);
    if (!arr.length) return;
    setFiles(fs => [...fs.filter(f => f.state !== 'lendo'), ...arr.map(f => ({ name: f.name, state: 'lendo' as const }))]);
    // Um arquivo por vez: protege o limite da IA e mantém a ordem
    for (const file of arr) {
      try {
        const txs = await readOne(file);
        setRows(prev => {
          const already = prev.filter(r => r.keep);
          const marked = markDuplicates([...data.transactions, ...already], txs);
          return [...prev, ...marked.map(t => ({ ...t, keep: !t.duplicate }))];
        });
        setStatus(file.name, { state: 'ok', message: `${txs.length} lançamentos lidos` });
      } catch (e: any) {
        setStatus(file.name, { state: 'erro', message: e?.message || 'Falha ao ler o arquivo.' });
      }
    }
  }

  // Arquivos enviados pelo "Compartilhar" do celular (app instalado): lê assim que a tela abre
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('compartilhado')) return;
    url.searchParams.delete('compartilhado');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    takeSharedFiles().then(fs => { if (fs.length) handleFiles(fs); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lançamentos do Open Finance entram na mesma revisão (duplicados já vêm desmarcados)
  const addFromBank = (txs: (Transaction & { duplicate: boolean })[]) =>
    setRows(prev => {
      const ids = new Set(prev.map(r => r.externalId).filter(Boolean));
      return [...prev, ...txs.filter(t => !t.externalId || !ids.has(t.externalId)).map(t => ({ ...t, keep: !t.duplicate }))];
    });

  const kept = rows.filter(r => r.keep);
  const save = () => {
    dispatch({ type: 'addTransactions', txs: kept.map(({ duplicate: _d, keep: _k, ...t }) => t) });
    setRows([]);
    setFiles([]);
    go('painel');
  };
  const update = (id: string, patch: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)));
  const totalIn = kept.filter(r => r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const totalOut = kept.filter(r => r.amount < 0).reduce((s, r) => s - r.amount, 0);

  return (
    <div className="space-y-4">
      <h1 className="font-display text-[26px] text-ink">Importar extrato ou fatura</h1>

      <OpenFinance onImport={addFromBank} />

      <Card>
        <div
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
          className={`flex flex-col items-center rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors ${dragging ? 'border-brand bg-brand-soft' : 'border-line'}`}
        >
          <FileUp className="h-9 w-9 text-brand" aria-hidden />
          <p className="mt-3 text-[15px] font-semibold">Arraste os arquivos aqui</p>
          <p className="mt-1 text-[13px] text-muted">PDF ou foto (lidos pela IA) · CSV ou OFX (lidos no aparelho) · até 3 MB cada</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button onClick={() => fileInput.current?.click()} disabled={busy}><FileUp className="h-4 w-4" />Escolher arquivos</Button>
            <Button variant="secondary" onClick={() => cameraInput.current?.click()} disabled={busy}><Camera className="h-4 w-4" />Tirar foto</Button>
          </div>
          <input ref={fileInput} type="file" multiple hidden accept=".pdf,image/*,.csv,.txt,.ofx" onChange={e => { if (e.target.files) handleFiles(e.target.files); e.target.value = ''; }} />
          <input ref={cameraInput} type="file" hidden accept="image/*" capture="environment" onChange={e => { if (e.target.files) handleFiles(e.target.files); e.target.value = ''; }} />
        </div>

        <details className="mt-4 text-[13.5px]">
          <summary className="cursor-pointer font-medium text-brand">Opções (nome da conta, observações para a IA)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Nome da conta ou cartão" hint="Se vazio, a IA usa o nome do banco que aparece no arquivo.">
              <input className={inputCls} value={account} onChange={e => setAccount(e.target.value)} placeholder="Ex.: Cartão Nubank" maxLength={40} />
            </Field>
            <Field label="Observação para a IA" hint="Ex.: “fatura com vencimento em março de 2026”.">
              <input className={inputCls} value={hint} onChange={e => setHint(e.target.value)} maxLength={200} />
            </Field>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" checked={invertCsv} onChange={e => setInvertCsv(e.target.checked)} />
              O CSV é de fatura de cartão (compras aparecem com valor positivo)
            </label>
          </div>
        </details>

        {files.length > 0 && (
          <ul className="mt-4 space-y-2">
            {files.map(f => (
              <li key={f.name} className="text-[13.5px]">
                {f.state === 'lendo' && <span className="flex items-center gap-2 text-muted"><Loader2 className="h-4 w-4 animate-spin" />Lendo {f.name}… (pode levar até um minuto)</span>}
                {f.state === 'ok' && <Note tone="good"><b>{f.name}</b>: {f.message}</Note>}
                {f.state === 'erro' && <Note tone="bad"><b>{f.name}</b>: {f.message}</Note>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {rows.length > 0 && (
        <Card
          title={`Revise antes de salvar (${kept.length} de ${rows.length})`}
          subtitle={`Entradas ${brl(totalIn)} · Saídas ${brl(totalOut)}. Desmarque o que não quiser importar.`}
          action={<Button onClick={save} disabled={!kept.length}>Salvar {kept.length}</Button>}
        >
          {rows.some(r => r.duplicate) && <div className="mb-3"><Note tone="warn">Alguns lançamentos já existiam e vieram desmarcados para não contar em dobro.</Note></div>}
          {/* Celular: [✓] descrição | valor  /  categoria | remover. Tela larga: uma linha por lançamento. */}
          <ul className="divide-y divide-line text-[13.5px]">
            {rows.map(r => (
              <li key={r.id} className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2 sm:grid-cols-[auto_minmax(0,1fr)_180px_8rem_auto] ${r.keep ? '' : 'opacity-50'}`}>
                <input type="checkbox" className="h-4 w-4" checked={r.keep} onChange={e => update(r.id, { keep: e.target.checked })} aria-label={`Importar ${r.description}`} />
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.description}</p>
                  <p className="truncate text-[12px] text-muted">{dateBR(r.date)} · {r.account}{r.installment ? ` · parcela ${r.installment}` : ''}{r.duplicate ? ' · já importado' : ''}</p>
                </div>
                <span className={`text-right whitespace-nowrap tabular font-semibold sm:order-4 ${r.amount > 0 ? 'text-good' : ''}`}>{r.amount > 0 ? '+' : '−'} {brl(Math.abs(r.amount))}</span>
                <select value={r.category} onChange={e => update(r.id, { category: e.target.value as CategoryId })} className="col-start-2 min-h-9 w-full min-w-0 rounded-lg border border-line bg-card px-1.5 text-[13px] sm:order-3 sm:col-start-auto" aria-label={`Categoria de ${r.description}`}>
                  {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
                <button type="button" onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))} className="flex h-9 w-9 items-center justify-center justify-self-end text-muted hover:text-bad sm:order-5" aria-label={`Remover ${r.description}`}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Dicas para a leitura sair certa">
        <ul className="list-disc space-y-1.5 pl-5 text-[13.5px] text-muted">
          <li>Prefira o <b>PDF baixado do app do banco</b> à foto: a leitura é mais precisa.</li>
          <li>Na foto, enquadre só a lista de lançamentos, com boa luz e sem cortar valores.</li>
          <li>Importe o <b>extrato da conta e a fatura do cartão</b>: o pagamento da fatura é marcado como “Pagamento de fatura” e não conta duas vezes.</li>
          <li>Pode importar o mesmo mês de novo: lançamentos repetidos são detectados e desmarcados.</li>
        </ul>
      </Card>
    </div>
  );
}
