import { useMemo, useState } from 'react';
import { Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { brl0, currentMonth, monthLabel, uid } from '../lib/format';
import { emergencyTarget, isEmergencyGoal, monthlyNeeded, monthsLeft, monthsToReach, progress, sortGoals } from '../lib/goals';
import { evaluateMethod } from '../lib/methods';
import { overview } from '../lib/summary';
import type { Goal } from '../lib/types';
import { useStore } from '../store';
import { Button, Card, Field, Note, Progress, inputCls } from './ui';

const blank = (): Goal => {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return { id: uid(), name: '', target: 0, saved: 0, deadline: currentMonth(d), priority: 2 };
};

export function Goals() {
  const { data, dispatch } = useStore();
  const [editing, setEditing] = useState<Goal | null>(null);
  const ov = useMemo(() => overview(data.transactions), [data.transactions]);
  const surplus = useMemo(() => evaluateMethod(ov, data.settings).surplus + (ov.avgByCategory.investimentos ?? 0), [ov, data.settings]);
  const goals = sortGoals(data.goals);
  const totalNeeded = goals.reduce((s, g) => s + monthlyNeeded(g), 0);
  const reserve = emergencyTarget(ov);
  const hasEmergency = data.goals.some(isEmergencyGoal);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[26px] text-ink">Objetivos</h1>
        <Button onClick={() => setEditing(blank())}><Plus className="h-4 w-4" />Novo objetivo</Button>
      </div>

      {data.goals.length > 0 && (
        <Note tone={totalNeeded <= surplus ? 'good' : 'warn'}>
          Seus objetivos pedem <b>{brl0(totalNeeded)}/mês</b>. Hoje você guarda ou investe cerca de <b>{brl0(surplus)}/mês</b>.
          {totalNeeded > surplus ? ' Veja as realocações na aba Orçamento ou estenda algum prazo.' : ' Dá para cumprir todos no prazo.'}
        </Note>
      )}

      {!hasEmergency && reserve > 0 && (
        <Card title="Sugestão: reserva de emergência" subtitle="O primeiro objetivo de qualquer plano financeiro">
          <p className="text-[14px] leading-relaxed text-muted">
            Com seus gastos essenciais de {brl0(ov.avgByBucket.essencial)}/mês, uma reserva de 6 meses é <b className="text-ink">{brl0(reserve)}</b>.
            Guarde em algo com liquidez diária (Tesouro Selic ou CDB com liquidez diária).
          </p>
          <Button className="mt-3" variant="secondary" onClick={() => {
            const d = new Date(); d.setMonth(d.getMonth() + 24);
            setEditing({ id: uid(), name: 'Reserva de emergência', target: reserve, saved: 0, deadline: currentMonth(d), priority: 1 });
          }}><Target className="h-4 w-4" />Criar este objetivo</Button>
        </Card>
      )}

      {editing && <GoalForm goal={editing} onClose={() => setEditing(null)} onSave={g => { dispatch({ type: 'upsertGoal', goal: g }); setEditing(null); }} />}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {goals.map(g => {
          const need = monthlyNeeded(g);
          const p = progress(g);
          const eta = monthsToReach(g, Math.min(need, Math.max(0, surplus)));
          return (
            <Card key={g.id} title={g.name} subtitle={`Prioridade ${g.priority} · prazo ${monthLabel(g.deadline)} (${monthsLeft(g)} meses)`}
              action={
                <div className="flex gap-1">
                  <button type="button" className="p-1.5 text-muted hover:text-brand" onClick={() => setEditing(g)} aria-label={`Editar ${g.name}`}><Pencil className="h-4 w-4" /></button>
                  <button type="button" className="p-1.5 text-muted hover:text-bad" onClick={() => { if (confirm(`Apagar o objetivo “${g.name}”?`)) dispatch({ type: 'deleteGoal', id: g.id }); }} aria-label={`Apagar ${g.name}`}><Trash2 className="h-4 w-4" /></button>
                </div>
              }>
              <div className="flex items-baseline justify-between text-[13.5px]">
                <span className="font-display text-[22px] text-ink tabular">{brl0(g.saved)}</span>
                <span className="text-muted tabular">de {brl0(g.target)} · {Math.round(p)}%</span>
              </div>
              <div className="mt-2"><Progress value={p} /></div>
              {p >= 100 ? (
                <p className="mt-3 text-[13.5px] font-medium text-good">Objetivo alcançado!</p>
              ) : (
                <p className="mt-3 text-[13.5px] text-muted">
                  Guarde <b className="text-ink">{brl0(need)}/mês</b> para chegar no prazo.
                  {Number.isFinite(eta) && eta > monthsLeft(g) && ` No ritmo atual, levaria ${eta} meses.`}
                </p>
              )}
              <AddMoney goal={g} />
            </Card>
          );
        })}
      </div>

      {!data.goals.length && !editing && (
        <p className="py-6 text-center text-[14px] text-muted">Nenhum objetivo ainda. Que tal começar pela reserva de emergência?</p>
      )}
    </div>
  );
}

function AddMoney({ goal }: { goal: Goal }) {
  const { dispatch } = useStore();
  const [v, setV] = useState('');
  const add = () => {
    const n = Number(v.replace(',', '.'));
    if (!Number.isFinite(n) || n === 0) return;
    dispatch({ type: 'upsertGoal', goal: { ...goal, saved: Math.max(0, goal.saved + n) } });
    setV('');
  };
  return (
    <div className="mt-3 flex gap-2">
      <input inputMode="decimal" className={inputCls} placeholder="Valor guardado (R$)" value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} aria-label={`Registrar valor guardado em ${goal.name}`} />
      <Button variant="secondary" onClick={add}>Registrar</Button>
    </div>
  );
}

function GoalForm({ goal, onSave, onClose }: { goal: Goal; onSave: (g: Goal) => void; onClose: () => void }) {
  const [g, setG] = useState(goal);
  const valid = g.name.trim() && g.target > 0 && /^\d{4}-\d{2}$/.test(g.deadline);
  return (
    <Card title={goal.name ? 'Editar objetivo' : 'Novo objetivo'}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2"><Field label="Nome"><input className={inputCls} value={g.name} onChange={e => setG({ ...g, name: e.target.value.slice(0, 60) })} placeholder="Ex.: Entrada do apartamento" /></Field></div>
        <Field label="Valor alvo (R$)"><input type="number" min={0} className={inputCls} value={g.target || ''} onChange={e => setG({ ...g, target: Math.max(0, Number(e.target.value) || 0) })} /></Field>
        <Field label="Já guardado (R$)"><input type="number" min={0} className={inputCls} value={g.saved || ''} onChange={e => setG({ ...g, saved: Math.max(0, Number(e.target.value) || 0) })} /></Field>
        <Field label="Prazo"><input type="month" className={inputCls} value={g.deadline} onChange={e => setG({ ...g, deadline: e.target.value })} /></Field>
        <Field label="Prioridade">
          <select className={inputCls} value={g.priority} onChange={e => setG({ ...g, priority: Number(e.target.value) })}>
            <option value={1}>1 · Alta</option>
            <option value={2}>2 · Média</option>
            <option value={3}>3 · Baixa</option>
          </select>
        </Field>
      </div>
      <div className="mt-3 flex gap-2">
        <Button disabled={!valid} onClick={() => onSave({ ...g, name: g.name.trim() })}>Salvar</Button>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
      </div>
    </Card>
  );
}
