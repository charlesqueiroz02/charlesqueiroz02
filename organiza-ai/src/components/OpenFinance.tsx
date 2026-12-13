import { useEffect, useState } from 'react';
import { Landmark, Link2, Loader2, RefreshCw, ShieldCheck, Unlink } from 'lucide-react';
import { itemStatusLabel } from '../lib/openfinance';
import { disconnectItem, openConnectWidget, syncItem, type ItemInfo } from '../lib/openfinanceClient';
import { useResolvedTheme } from '../lib/theme';
import type { BankConnection, Transaction } from '../lib/types';
import { useStore } from '../store';
import { Button, Card, Note } from './ui';

type Msg = { tone: 'good' | 'warn' | 'bad' | 'info'; text: string };
type Marked = Transaction & { duplicate: boolean };

const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca';

const TONE = { good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad' };

/**
 * Conectar banco pelo Open Finance (Pluggy).
 * Os lançamentos sincronizados vão para a mesma lista de revisão dos arquivos:
 * nada entra no painel sem você conferir.
 */
export function OpenFinance({ onImport }: { onImport: (txs: Marked[]) => void }) {
  const { data, dispatch } = useStore();
  const theme = useResolvedTheme();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then(r => r.json())
      .then(h => setEnabled(!!h?.openFinance))
      .catch(() => setEnabled(false));
  }, []);

  const save = (item: ItemInfo, patch: Partial<BankConnection> = {}) => {
    const prev = data.connections.find(c => c.itemId === item.id);
    dispatch({
      type: 'upsertConnection',
      connection: {
        itemId: item.id,
        institution: item.institution,
        status: item.status,
        executionStatus: item.executionStatus,
        connectedAt: prev?.connectedAt ?? new Date().toISOString(),
        ...patch,
      },
    });
  };

  async function sync(conn: BankConnection) {
    setBusy(conn.itemId);
    setMsg(null);
    try {
      const r = await syncItem(conn, data.transactions, data.rules);
      save(r.item, { lastSync: new Date().toISOString() });
      if (r.txs.length) onImport(r.txs);
      const status = itemStatusLabel(r.item.status, r.item.executionStatus);
      const head = r.txs.length
        ? `${r.txs.length} lançamentos novos de ${r.item.institution}. Confira na lista abaixo e salve.`
        : `Nenhum lançamento novo em ${r.item.institution}.`;
      const tail = r.item.status === 'UPDATING' ? ' O banco ainda está enviando dados; sincronize de novo em alguns minutos.' : '';
      setMsg({ tone: status.tone === 'bad' ? 'bad' : r.txs.length ? 'good' : 'info', text: head + tail });
    } catch (e: any) {
      if (e?.status === 404) dispatch({ type: 'upsertConnection', connection: { ...conn, status: 'LOGIN_ERROR' } });
      setMsg({ tone: 'bad', text: e?.message || 'Falha ao sincronizar.' });
    } finally {
      setBusy(null);
    }
  }

  async function connect(itemId?: string) {
    setBusy(itemId ?? 'novo');
    setMsg(null);
    try {
      const item = await openConnectWidget({ itemId, theme });
      if (!item) return setMsg(null);
      const conn: BankConnection = { itemId: item.id, institution: item.institution, connectedAt: new Date().toISOString(), status: item.status, executionStatus: item.executionStatus };
      save(item);
      setBusy(null);
      await sync({ ...conn, lastSync: data.connections.find(c => c.itemId === item.id)?.lastSync });
    } catch (e: any) {
      setMsg({ tone: 'bad', text: e?.message || 'Não foi possível conectar.' });
    } finally {
      setBusy(null);
    }
  }

  async function disconnect(conn: BankConnection) {
    if (!confirm(`Desconectar ${conn.institution}? O app deixa de ler esse banco. Os lançamentos já salvos continuam aqui.`)) return;
    setBusy(conn.itemId);
    try {
      await disconnectItem(conn.itemId);
      dispatch({ type: 'removeConnection', itemId: conn.itemId });
      setMsg({ tone: 'info', text: `${conn.institution} desconectado. O consentimento no banco foi encerrado.` });
    } catch (e: any) {
      setMsg({ tone: 'bad', text: e?.message || 'Falha ao desconectar.' });
    } finally {
      setBusy(null);
    }
  }

  const offline = typeof navigator !== 'undefined' && !navigator.onLine;

  return (
    <Card
      title={<span className="inline-flex items-center gap-2"><Landmark className="h-4 w-4 text-brand" aria-hidden />Conectar banco (Open Finance)</span>}
      subtitle="Traz extrato e fatura direto do banco, com a sua autorização no app do banco. Sem senha no Organiza."
      action={
        <Button onClick={() => connect()} disabled={!enabled || !!busy || offline}>
          {busy === 'novo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          Conectar banco
        </Button>
      }
    >
      {enabled === false && (
        <Note tone="warn">
          O Open Finance ainda não foi ativado neste servidor. Quem publica o app precisa criar uma conta na Pluggy e cadastrar
          PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET. Enquanto isso, importe PDF, foto, CSV ou OFX abaixo.
        </Note>
      )}
      {offline && enabled && <Note tone="warn">Sem internet: conectar e sincronizar precisam de conexão.</Note>}

      {data.connections.length > 0 && (
        <ul className="mt-1 divide-y divide-line">
          {data.connections.map(c => {
            const s = itemStatusLabel(c.status, c.executionStatus);
            const needsAuth = c.status === 'LOGIN_ERROR' || c.status === 'WAITING_USER_ACTION' || c.status === 'WAITING_USER_INPUT';
            const working = busy === c.itemId;
            return (
              <li key={c.itemId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate text-[14px] font-semibold text-ink">{c.institution}</p>
                  <p className="text-[12.5px] text-muted">
                    <span className={`mr-2 inline-block rounded-full px-2 py-0.5 text-[11.5px] font-medium ${TONE[s.tone]}`}>{s.text}</span>
                    Última sincronização: {when(c.lastSync)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {needsAuth ? (
                    <Button variant="secondary" onClick={() => connect(c.itemId)} disabled={!enabled || !!busy}>
                      <ShieldCheck className="h-4 w-4" />Reautorizar
                    </Button>
                  ) : (
                    <Button variant="secondary" onClick={() => sync(c)} disabled={!enabled || !!busy || offline}>
                      {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Sincronizar
                    </Button>
                  )}
                  <Button variant="danger" onClick={() => disconnect(c)} disabled={!enabled || !!busy} aria-label={`Desconectar ${c.institution}`}>
                    <Unlink className="h-4 w-4" />
                    <span className="hidden sm:inline">Desconectar</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {msg && <div className="mt-3"><Note tone={msg.tone}>{msg.text}</Note></div>}

      <p className="mt-3 text-[12px] leading-relaxed text-muted">
        A conexão é feita pela Pluggy, empresa autorizada no Open Finance Brasil. Você escolhe o banco, confirma no app dele e pode
        revogar quando quiser (aqui ou no próprio banco). O acesso é só de leitura: ninguém consegue fazer pagamentos por aqui.
        Os lançamentos ficam só neste aparelho.
      </p>
    </Card>
  );
}
