import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Check, Eye, Loader2, MessageCircle, Navigation, RotateCcw, Sparkles, X } from 'lucide-react';
import { assistantContext, toolKind } from '../lib/assistant';
import {
  askModel,
  callsOf,
  ChatError,
  EMPTY_CHAT,
  handleCalls,
  loadChat,
  saveChat,
  trimHistory,
  userTurn,
  type ChatState,
  type Content,
  type Part,
} from '../lib/chatEngine';
import type { StoreAction } from '../lib/assistant';
import { useStore } from '../store';
import type { TabId } from '../App';

/** Nas partes guardadas no aparelho anotamos o resumo e a decisão de cada alteração (o servidor descarta esses campos). */
type LocalPart = Part & { resumo?: string; decisao?: 'confirmado' | 'recusado' | 'erro' | 'pendente' };

const READ_LABEL: Record<string, string> = {
  resumo_financeiro: 'Consultou o resumo financeiro',
  buscar_lancamentos: 'Procurou nos lançamentos',
  listar_contas: 'Consultou bancos e cartões',
  listar_metas: 'Consultou os objetivos',
  ver_orcamento: 'Consultou o orçamento',
};
const SCREEN_LABEL: Record<string, string> = { painel: 'Painel', importar: 'Importar', lancamentos: 'Lançamentos', orcamento: 'Orçamento', objetivos: 'Objetivos', organizador: 'Organizador IA' };

const SUGGESTIONS = [
  'Como estão minhas finanças?',
  'Onde posso economizar este mês?',
  'Crie uma reserva de emergência para mim',
  'Quanto gastei com delivery?',
  'Qual método de organização combina comigo?',
];

const MAX_ROUNDS = 8;
const tick = () => new Promise(r => setTimeout(r, 30));

/** Abre o assistente de qualquer lugar do app (com uma pergunta opcional). */
export const openAssistant = (texto?: string) => window.dispatchEvent(new CustomEvent('organiza:assistente', { detail: { texto } }));

export function Assistant({ tab, go }: { tab: TabId; go: (t: TabId) => void }) {
  const { data, dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [chat, setChatState] = useState<ChatState>(loadChat);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const dataRef = useRef(data);
  dataRef.current = data;
  const chatRef = useRef(chat);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const setChat = (c: ChatState) => {
    chatRef.current = c;
    setChatState(c);
    saveChat(c);
  };

  useEffect(() => {
    const onOpen = (e: Event) => {
      setOpen(true);
      const texto = (e as CustomEvent).detail?.texto;
      if (typeof texto === 'string' && texto) setTimeout(() => send(texto), 0);
      else setTimeout(() => inputRef.current?.focus(), 50);
    };
    window.addEventListener('organiza:assistente', onOpen);
    return () => window.removeEventListener('organiza:assistente', onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [chat.history.length, chat.pending.length, busy, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const env = () => ({
    data: dataRef.current,
    dispatch: (a: StoreAction) => dispatch(a),
    go: (screen: string) => {
      go(screen as TabId);
      // No celular o chat cobre a tela: fecha para a pessoa ver o que abriu
      if (window.matchMedia('(max-width: 1023px)').matches) setOpen(false);
    },
    context: () => assistantContext(dataRef.current, tabRef.current),
  });

  /** Conversa com o modelo até ele responder em texto ou pedir uma confirmação. */
  async function run(start: ChatState) {
    setBusy(true);
    setError('');
    let state = start;
    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const { parts, model } = await askModel(state.history, state.model, env().context());
        const modelTurn: Content = { role: 'model', parts };
        let history = trimHistory([...state.history, modelTurn]);
        const calls = callsOf(modelTurn);
        if (!calls.length) {
          setChat({ ...state, history, model, pending: [], responses: [] });
          return;
        }
        const { responses, pending } = handleCalls(calls, env());
        // Anota no histórico o que cada alteração faria, para mostrar o cartão de confirmação
        let callIdx = -1;
        const annotated: LocalPart[] = parts.map(p => {
          if (!p.functionCall) return p;
          callIdx++;
          const pend = pending.find(x => x.index === callIdx);
          if (pend) return { ...p, resumo: pend.plan.summary, decisao: 'pendente' };
          if (toolKind(p.functionCall.name) === 'alteracao') return { ...p, decisao: 'erro', resumo: String((responses[callIdx]?.response as any)?.erro ?? '') };
          return p;
        });
        history = [...history.slice(0, -1), { role: 'model', parts: annotated }];
        state = { ...state, history, model, pending, responses };
        if (pending.length) {
          setChat(state);
          return;
        }
        state = { ...state, history: [...history, userTurn(responses)!], pending: [], responses: [] };
        setChat(state);
      }
      setError('O assistente fez muitas consultas seguidas. Reformule a pergunta.');
    } catch (e) {
      setError(e instanceof ChatError ? e.message : 'O assistente não respondeu. Tente de novo.');
      // A pergunta fica no histórico; "Tentar de novo" reenvia
      setChat({ ...state, pending: [], responses: [] });
    } finally {
      setBusy(false);
    }
  }

  /** Marca a decisão na parte da chamada correspondente. */
  function markDecision(history: Content[], index: number, decisao: LocalPart['decisao']): Content[] {
    const last = history.length - 1;
    let callIdx = -1;
    const parts = history[last].parts.map((p: LocalPart) => {
      if (!p.functionCall) return p;
      callIdx++;
      return callIdx === index ? { ...p, decisao } : p;
    });
    return [...history.slice(0, last), { role: 'model', parts }];
  }

  async function decide(index: number, accept: boolean) {
    const c = chatRef.current;
    const p = c.pending.find(x => x.index === index);
    if (!p || busy) return;
    if (accept) p.plan.actions.forEach(a => dispatch(a));
    const responses = [...c.responses];
    responses[index] = { name: p.call.name, ...(p.call.id ? { id: p.call.id } : {}), response: accept ? p.plan.result : { recusado: true, mensagem: 'A pessoa não autorizou esta alteração.' } };
    const pending = c.pending.filter(x => x.index !== index);
    const history = markDecision(c.history, index, accept ? 'confirmado' : 'recusado');
    if (pending.length) {
      setChat({ ...c, history, pending, responses });
      return;
    }
    await tick(); // deixa o app aplicar a alteração antes de a IA consultar de novo
    const next = { ...c, history: [...history, userTurn(responses)!], pending: [], responses: [] };
    setChat(next);
    await run(next);
  }

  async function decideAll(accept: boolean) {
    const c = chatRef.current;
    if (busy || !c.pending.length) return;
    let history = c.history;
    const responses = [...c.responses];
    for (const p of c.pending) {
      if (accept) p.plan.actions.forEach(a => dispatch(a));
      responses[p.index] = { name: p.call.name, ...(p.call.id ? { id: p.call.id } : {}), response: accept ? p.plan.result : { recusado: true } };
      history = markDecision(history, p.index, accept ? 'confirmado' : 'recusado');
    }
    await tick();
    const next = { ...c, history: [...history, userTurn(responses)!], pending: [], responses: [] };
    setChat(next);
    await run(next);
  }

  async function send(raw: string) {
    const text = raw.trim().slice(0, 1500);
    if (!text || busy) return;
    if (!navigator.onLine) return setError('Sem internet: o assistente precisa de conexão.');
    setInput('');
    const c = chatRef.current;
    // Mensagem nova com confirmação em aberto = alteração recusada
    let history = c.history;
    const responses = [...c.responses];
    for (const p of c.pending) {
      responses[p.index] = { name: p.call.name, ...(p.call.id ? { id: p.call.id } : {}), response: { recusado: true, mensagem: 'A pessoa mandou outra mensagem sem confirmar.' } };
      history = markDecision(history, p.index, 'recusado');
    }
    const next: ChatState = { ...c, history: [...history, userTurn(c.pending.length ? responses : [], text)!], pending: [], responses: [] };
    setChat(next);
    await run(next);
  }

  const retry = () => {
    const c = chatRef.current;
    const last = c.history[c.history.length - 1];
    if (last?.role === 'user') run(c);
  };

  const reset = () => {
    setChat(EMPTY_CHAT);
    setError('');
  };

  const lastIsUser = chat.history[chat.history.length - 1]?.role === 'user';

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 50); }}
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-20 flex h-14 items-center gap-2 rounded-full bg-primary px-4 text-[14px] font-semibold text-on-primary shadow-lg shadow-black/20 hover:bg-primary-hover lg:bottom-6 lg:right-6"
          aria-label="Abrir o assistente"
        >
          <MessageCircle className="h-5 w-5" aria-hidden />
          <span className="hidden sm:inline">Assistente</span>
        </button>
      )}

      {open && (
        <section
          className="fixed inset-0 z-40 flex flex-col bg-paper pt-[env(safe-area-inset-top)] lg:inset-auto lg:bottom-6 lg:right-6 lg:h-[min(720px,calc(100dvh-7rem))] lg:w-[420px] lg:rounded-2xl lg:border lg:border-line lg:pt-0 lg:shadow-2xl lg:shadow-black/25"
          role="dialog"
          aria-label="Assistente"
        >
          <header className="flex items-center gap-2 border-b border-line px-4 py-3">
            <Sparkles className="h-5 w-5 text-brand" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold text-ink">Assistente</h2>
              <p className="truncate text-[12px] text-muted">Consulta e organiza o app com você</p>
            </div>
            {chat.history.length > 0 && (
              <button type="button" onClick={reset} disabled={busy} className="flex h-9 items-center gap-1 rounded-lg px-2 text-[12.5px] text-muted hover:text-ink disabled:opacity-50" title="Começar uma nova conversa">
                <RotateCcw className="h-4 w-4" aria-hidden />Nova
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:text-ink" aria-label="Fechar o assistente">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {chat.history.length === 0 && (
              <div className="space-y-3">
                <Bubble side="model">
                  Oi! Eu vejo seus lançamentos, orçamento e objetivos e posso <b>criar metas, lançar gastos, corrigir categorias e ajustar o orçamento</b> por você.
                  Antes de mudar qualquer coisa, eu peço sua confirmação.
                </Bubble>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map(s => (
                    <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-line bg-card px-3 py-1.5 text-left text-[13px] text-ink hover:border-brand hover:text-brand">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {chat.history.map((c, i) => (
              <Turn key={i} content={c} pendingIdx={i === chat.history.length - 1 ? chat.pending.map(p => p.index) : []} busy={busy} onDecide={decide} />
            ))}

            {chat.pending.length > 1 && !busy && (
              <div className="flex flex-wrap gap-2 pl-1">
                <button type="button" onClick={() => decideAll(true)} className="rounded-lg bg-primary px-3 py-2 text-[13px] font-semibold text-on-primary hover:bg-primary-hover">Confirmar todas</button>
                <button type="button" onClick={() => decideAll(false)} className="rounded-lg border border-line bg-card px-3 py-2 text-[13px] font-semibold text-ink">Recusar todas</button>
              </div>
            )}

            {busy && (
              <div className="flex items-center gap-2 text-[13px] text-muted">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />Pensando…
              </div>
            )}
            {error && (
              <div className="rounded-xl bg-bad-soft px-3.5 py-3 text-[13.5px] text-bad" role="alert">
                {error}
                {lastIsUser && !busy && (
                  <button type="button" onClick={retry} className="ml-2 font-semibold underline underline-offset-2">Tentar de novo</button>
                )}
              </div>
            )}
          </div>

          <form
            className="border-t border-line bg-card px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 lg:rounded-b-2xl lg:pb-3"
            onSubmit={e => { e.preventDefault(); send(input); }}
          >
            {chat.pending.length > 0 && !busy && <p className="mb-2 text-[12px] text-muted">Confirme ou recuse a alteração acima, ou escreva outra coisa.</p>}
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); } }}
                rows={1}
                maxLength={1500}
                placeholder="Pergunte ou peça uma mudança…"
                aria-label="Mensagem para o assistente"
                className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-line bg-paper px-3 py-2.5 text-[14.5px] text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none"
              />
              <button type="submit" disabled={busy || !input.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-40" aria-label="Enviar">
                <ArrowUp className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-muted">
              Para responder, a IA (Google Gemini) recebe os dados que consultar: valores, datas e descrições dos lançamentos. Nunca senhas. A conversa fica só neste aparelho.
            </p>
          </form>
        </section>
      )}
    </>
  );
}

function Bubble({ side, children }: { side: 'user' | 'model'; children: ReactNode }) {
  return side === 'user' ? (
    <div className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-[14px] text-on-primary">{children}</div>
  ) : (
    <div className="max-w-[92%] break-words rounded-2xl rounded-bl-md border border-line bg-card px-3.5 py-2.5 text-[14px] leading-relaxed text-ink">{children}</div>
  );
}

function Turn({ content, pendingIdx, busy, onDecide }: { content: Content; pendingIdx: number[]; busy: boolean; onDecide: (i: number, ok: boolean) => void }) {
  if (content.role === 'user') {
    const text = content.parts.map(p => p.text).filter(Boolean).join('\n');
    return text ? <Bubble side="user">{text}</Bubble> : null;
  }
  let callIdx = -1;
  return (
    <>
      {(content.parts as LocalPart[]).map((p, k) => {
        if (p.thought) return null;
        if (p.text?.trim()) return <Bubble key={k} side="model"><RichText text={p.text} /></Bubble>;
        if (!p.functionCall) return null;
        callIdx++;
        const idx = callIdx;
        const { name, args } = p.functionCall;
        const kind = toolKind(name);
        if (kind === 'leitura') return <Meta key={k} icon={<Eye className="h-3.5 w-3.5" aria-hidden />}>{READ_LABEL[name] ?? name}</Meta>;
        if (kind === 'navegacao') return <Meta key={k} icon={<Navigation className="h-3.5 w-3.5" aria-hidden />}>Abriu a tela {SCREEN_LABEL[args?.tela] ?? args?.tela}</Meta>;
        const waiting = pendingIdx.includes(idx);
        const d = p.decisao;
        return (
          <div key={k} className={`max-w-[92%] rounded-2xl border px-3.5 py-3 text-[13.5px] ${d === 'erro' ? 'border-line bg-paper text-muted' : 'border-brand/40 bg-brand-soft text-brand-dark'}`}>
            <p className="text-[11.5px] font-semibold uppercase tracking-wide opacity-80">{d === 'erro' ? 'Alteração não possível' : 'Alteração proposta'}</p>
            <p className="mt-1 leading-relaxed"><RichText text={p.resumo || name} /></p>
            {waiting && d === 'pendente' && (
              <div className="mt-2.5 flex gap-2">
                <button type="button" disabled={busy} onClick={() => onDecide(idx, true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-50">
                  <Check className="h-4 w-4" aria-hidden />Confirmar
                </button>
                <button type="button" disabled={busy} onClick={() => onDecide(idx, false)} className="rounded-lg border border-line bg-card px-3 py-1.5 text-[13px] font-semibold text-ink disabled:opacity-50">
                  Recusar
                </button>
              </div>
            )}
            {d === 'confirmado' && <p className="mt-1.5 text-[12.5px] font-semibold text-good">✓ Feito</p>}
            {d === 'recusado' && <p className="mt-1.5 text-[12.5px] font-semibold text-muted">Recusada</p>}
            {d === 'pendente' && !waiting && <p className="mt-1.5 text-[12.5px] text-muted">Não confirmada</p>}
          </div>
        );
      })}
    </>
  );
}

function Meta({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <p className="flex items-center gap-1.5 pl-1 text-[12px] text-muted">{icon}{children}</p>;
}

/** Markdown mínimo e seguro: parágrafos, listas e **negrito**. Nada de HTML vindo da IA. */
function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag key={blocks.length} className={`my-1 space-y-0.5 pl-5 ${list.ordered ? 'list-decimal' : 'list-disc'}`}>
        {list.items.map((it, i) => <li key={i}>{inline(it)}</li>)}
      </Tag>,
    );
    list = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)/);
    const numbered = line.match(/^\d+[.)]\s+(.*)/);
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    flush();
    if (!line) continue;
    const heading = line.match(/^#{1,4}\s+(.*)/);
    blocks.push(<p key={blocks.length} className={`my-1 ${heading ? 'font-semibold' : ''}`}>{inline(heading ? heading[1] : line)}</p>);
  }
  flush();
  return <>{blocks}</>;
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).map((chunk, i) => (chunk.startsWith('**') && chunk.endsWith('**') && chunk.length > 4 ? <strong key={i}>{chunk.slice(2, -2)}</strong> : chunk));
}
