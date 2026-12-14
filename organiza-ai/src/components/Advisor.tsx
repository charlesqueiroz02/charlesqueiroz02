import { useMemo, useState } from 'react';
import { ArrowRight, Bot, Loader2, MessageCircle, Plus, Sparkles } from 'lucide-react';
import { openAssistant } from './Assistant';
import { advisorPayload, buildAdvisorInput, fallbackPlan } from '../lib/advisor';
import { AI_REASON_TEXT, type AiReason } from '../lib/aiStatus';
import { brl0, currentMonth, uid } from '../lib/format';
import { METHODS } from '../lib/methods';
import type { AdvisorPlan } from '../lib/types';
import { useStore } from '../store';
import { Button, Card, Note, inputCls } from './ui';

const QUICK = [
  'Como sobrar mais dinheiro no fim do mês?',
  'Vale a pena quitar minhas parcelas antes?',
  'Quanto tempo para juntar 6 meses de reserva?',
];

export function Advisor() {
  const { data, dispatch } = useStore();
  const [question, setQuestion] = useState('');
  const [plan, setPlan] = useState<AdvisorPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiIssue, setAiIssue] = useState<string>('');
  const input = useMemo(() => buildAdvisorInput(data.transactions, data.goals, data.settings), [data]);

  const run = async (q = question) => {
    setLoading(true);
    setAiIssue('');
    try {
      const res = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ summary: advisorPayload(input, q) }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.source === 'ia' && body.plan) {
        setPlan(body.plan);
      } else {
        const reason = body?.aiStatus?.reason as Exclude<AiReason, 'ok'> | undefined;
        setAiIssue(reason ? `${AI_REASON_TEXT[reason].title} ${AI_REASON_TEXT[reason].fix}` : body?.error || 'A IA não respondeu.');
        setPlan(fallbackPlan(input));
      }
    } catch {
      setAiIssue('Sem conexão com o servidor.');
      setPlan(fallbackPlan(input));
    } finally {
      setLoading(false);
    }
  };

  const addGoal = (g: AdvisorPlan['goalSuggestions'][number]) => {
    const months = g.monthly > 0 ? Math.min(120, Math.max(1, Math.ceil(g.target / g.monthly))) : 24;
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    dispatch({ type: 'upsertGoal', goal: { id: uid(), name: g.name, target: g.target, saved: 0, deadline: currentMonth(d), priority: /reserva|emerg|d[ií]vida/i.test(g.name) ? 1 : 2 } });
  };

  if (!data.transactions.length) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-[26px] text-ink">Organizador IA</h1>
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"><MessageCircle className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-[14.5px] font-semibold text-ink">Converse com o assistente</p>
            <p className="text-[13px] text-muted">Pergunte qualquer coisa sobre suas finanças e peça mudanças: criar metas, lançar gastos, corrigir categorias, ajustar o orçamento. Ele pede sua confirmação antes de alterar.</p>
          </div>
          <Button onClick={() => openAssistant()}><MessageCircle className="h-4 w-4" />Abrir conversa</Button>
        </div>
      </Card>
        <Note>Importe pelo menos um extrato ou fatura para o organizador montar seu plano completo.</Note>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="font-display text-[26px] text-ink">Organizador IA</h1>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"><MessageCircle className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-[14.5px] font-semibold text-ink">Converse com o assistente</p>
            <p className="text-[13px] text-muted">Pergunte qualquer coisa sobre suas finanças e peça mudanças: criar metas, lançar gastos, corrigir categorias, ajustar o orçamento. Ele pede sua confirmação antes de alterar.</p>
          </div>
          <Button onClick={() => openAssistant()}><MessageCircle className="h-4 w-4" />Abrir conversa</Button>
        </div>
      </Card>

      <Card title="Plano completo" subtitle="Diagnóstico, realocações, objetivos e próximos passos de uma vez">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><Bot className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] leading-relaxed">
              Vou analisar {input.overview.months} {input.overview.months === 1 ? 'mês' : 'meses'} de lançamentos pelo método <b>{METHODS[data.settings.method].name}</b> e propor
              realocações, objetivos e próximos passos. Se quiser, faça uma pergunta.
            </p>
            <textarea
              className={`${inputCls} mt-3 min-h-20 py-2`}
              placeholder="Ex.: quero trocar de carro em 2 anos, é possível?"
              value={question}
              maxLength={400}
              onChange={e => setQuestion(e.target.value)}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK.map(q => (
                <button key={q} type="button" onClick={() => { setQuestion(q); run(q); }} disabled={loading} className="rounded-full border border-line px-3 py-1 text-[12.5px] text-muted hover:border-brand hover:text-brand">
                  {q}
                </button>
              ))}
            </div>
            <Button className="mt-3" onClick={() => run()} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {loading ? 'Analisando…' : plan ? 'Gerar de novo' : 'Gerar meu plano'}
            </Button>
            <p className="mt-2 text-[12px] text-muted">Vão para a IA só os totais por categoria, metas e os nomes dos estabelecimentos onde você mais gasta. Nada de nome, CPF ou número de conta.</p>
          </div>
        </div>
      </Card>

      {plan && (
        <>
          {plan.source === 'automatico' && <Note tone="warn">Plano automático (regras do app), sem a IA. {aiIssue}</Note>}
          <Card title="Diagnóstico" subtitle={plan.source === 'ia' ? 'Pelo organizador IA' : 'Pelas regras do app'}>
            <p className="whitespace-pre-line text-[14.5px] leading-relaxed">{plan.diagnosis}</p>
          </Card>

          {plan.reallocations.length > 0 && (
            <Card title="Realocações propostas" subtitle={`Total: ${brl0(plan.reallocations.reduce((s, r) => s + r.amount, 0))} por mês com novo destino`}>
              <ul className="space-y-2">
                {plan.reallocations.map((r, i) => (
                  <li key={i} className="rounded-xl border border-line p-3">
                    <p className="flex flex-wrap items-center gap-x-2 text-[14px] font-semibold">
                      {r.from} <ArrowRight className="h-4 w-4 text-brand" aria-label="para" /> {r.to}
                      <span className="ml-auto font-display text-[18px] text-brand tabular">{brl0(r.amount)}/mês</span>
                    </p>
                    <p className="mt-1 text-[12.5px] text-muted">{r.reason}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {plan.goalSuggestions.length > 0 && (
              <Card title="Objetivos sugeridos">
                <ul className="space-y-3">
                  {plan.goalSuggestions.map(g => {
                    const exists = data.goals.some(x => x.name.toLowerCase() === g.name.toLowerCase());
                    return (
                      <li key={g.name} className="rounded-xl border border-line p-3">
                        <p className="text-[14px] font-semibold">{g.name}</p>
                        <p className="text-[13px] text-muted">Alvo {brl0(g.target)} · guardar {brl0(g.monthly)}/mês</p>
                        <p className="mt-1 text-[12.5px] text-muted">{g.why}</p>
                        <Button variant="ghost" className="mt-1 -ml-2" disabled={exists} onClick={() => addGoal(g)}>
                          <Plus className="h-4 w-4" />{exists ? 'Já está nos seus objetivos' : 'Adicionar aos objetivos'}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
            <div className="space-y-4">
              {plan.alerts.length > 0 && (
                <Card title="Alertas">
                  <ul className="space-y-2">{plan.alerts.map((a, i) => <li key={i}><Note tone="warn">{a}</Note></li>)}</ul>
                </Card>
              )}
              {plan.nextSteps.length > 0 && (
                <Card title="Próximos passos">
                  <ol className="list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed">{plan.nextSteps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                </Card>
              )}
            </div>
          </div>
          <p className="text-[12px] text-muted">Conteúdo educativo para organizar seu orçamento. Não é recomendação de investimento.</p>
        </>
      )}
    </div>
  );
}
