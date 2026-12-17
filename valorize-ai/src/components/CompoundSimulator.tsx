import React, { useState, useMemo } from 'react';
import { Coins, Sparkles, ShieldCheck } from 'lucide-react';
import { StockData } from '../types';
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CHART, axisTick, tooltipStyle } from '../lib/chartTheme';
import { brl, num } from '../lib/valuation';

interface CompoundSimulatorProps {
  currentStock?: StockData;
}

export const CompoundSimulator: React.FC<CompoundSimulatorProps> = ({ currentStock }) => {
  const stockPrice = currentStock?.currentPrice || 21.80;
  const stockDivs = currentStock?.dividends || 1.65;
  const initialStockDy = stockPrice > 0 ? Number((((stockDivs / stockPrice) * 100)).toFixed(1)) : 8.0;

  const [initialInvestment, setInitialInvestment] = useState<number>(5000);
  const [monthlyContribution, setMonthlyContribution] = useState<number>(600);
  const [dividendYield, setDividendYield] = useState<number>(initialStockDy || 8.0);
  const [dividendGrowthRate, setDividendGrowthRate] = useState<number>(4.0); // 4% annual growth
  const [ipcaRate, setIpcaRate] = useState<number>(4.5); // 4.5% annual inflation
  const [years, setYears] = useState<number>(15);
  const [reinvestDividends, setReinvestDividends] = useState<boolean>(true);
  const [viewRealPurchasingPower, setViewRealPurchasingPower] = useState<boolean>(true);

  // Magic Number Calculation:
  // How many shares are needed so that monthly dividend >= 1 share price?
  // Monthly Div per share = stockDivs / 12
  // Magic Number = stockPrice / (stockDivs / 12) = (stockPrice * 12) / stockDivs
  const magicNumberShares = useMemo(() => {
    if (stockDivs <= 0 || stockPrice <= 0) return 100;
    const monthlyPerShare = stockDivs / 12;
    return Math.ceil(stockPrice / monthlyPerShare);
  }, [stockPrice, stockDivs]);

  const magicNumberCost = magicNumberShares * stockPrice;

  // Compound simulation engine
  const simulation = useMemo(() => {
    let balanceNominal = initialInvestment;
    let totalInvested = initialInvestment;
    
    let monthMagicNumberReached: number | null = null;
    let milestoneSalaryMonth: number | null = null;
    let milestone3kMonth: number | null = null;
    let milestone5kMonth: number | null = null;
    let milestone10kMonth: number | null = null;

    const yearlyRecords = [];

    const monthlyInflationRate = ipcaRate / 100 / 12;

    // Corrigido: antes o YIELD crescia todo ano sobre o patrimônio (8% virava ~14% em 15 anos).
    // Modelo correto: o yield sobre o valor de mercado fica constante; preços e proventos
    // crescem juntos à taxa informada (valorização das cotas).
    const monthlyDivRate = dividendYield / 100 / 12;
    const monthlyGrowth = Math.pow(1 + dividendGrowthRate / 100, 1 / 12) - 1;

    for (let month = 1; month <= years * 12; month++) {

      // Accumulated inflation discount factor: (1 + i)^-month
      const inflationDiscountFactor = Math.pow(1 + monthlyInflationRate, -month);

      totalInvested += monthlyContribution;

      // Monthly dividend earned
      const monthlyDividend = balanceNominal * monthlyDivRate;

      // Número mágico: provento do mês compra 1 ação (a cotação também sobe com o tempo)
      const priceNow = stockPrice * Math.pow(1 + monthlyGrowth, month);
      if (!monthMagicNumberReached && monthlyDividend >= priceNow) {
        monthMagicNumberReached = month;
      }

      // Check Passive Income Milestones (in current purchasing power or nominal)
      const adjustedMonthlyDiv = viewRealPurchasingPower ? (monthlyDividend * inflationDiscountFactor) : monthlyDividend;
      
      if (!milestoneSalaryMonth && adjustedMonthlyDiv >= 1518) {
        milestoneSalaryMonth = month;
      }
      if (!milestone3kMonth && adjustedMonthlyDiv >= 3000) {
        milestone3kMonth = month;
      }
      if (!milestone5kMonth && adjustedMonthlyDiv >= 5000) {
        milestone5kMonth = month;
      }
      if (!milestone10kMonth && adjustedMonthlyDiv >= 10000) {
        milestone10kMonth = month;
      }

      balanceNominal = balanceNominal * (1 + monthlyGrowth) + monthlyContribution + (reinvestDividends ? monthlyDividend : 0);

      if (month % 12 === 0) {
        const yr = month / 12;
        const discountYr = Math.pow(1 + (ipcaRate / 100), -yr);
        yearlyRecords.push({
          year: yr,
          totalInvested: Math.round(totalInvested),
          nominalBalance: Math.round(balanceNominal),
          realBalance: Math.round(balanceNominal * discountYr),
          nominalMonthlyDiv: Math.round(balanceNominal * monthlyDivRate),
          realMonthlyDiv: Math.round(balanceNominal * monthlyDivRate * discountYr)
        });
      }
    }

    const finalDiscount = Math.pow(1 + (ipcaRate / 100), -years);
    const finalNominalBalance = balanceNominal;
    const finalRealBalance = balanceNominal * finalDiscount;

    const finalNominalMonthlyDiv = finalNominalBalance * monthlyDivRate;
    const finalRealMonthlyDiv = finalNominalMonthlyDiv * finalDiscount;

    return {
      finalNominalBalance,
      finalRealBalance,
      totalInvested,
      finalNominalMonthlyDiv,
      finalRealMonthlyDiv,
      monthMagicNumberReached,
      milestoneSalaryMonth,
      milestone3kMonth,
      milestone5kMonth,
      milestone10kMonth,
      records: yearlyRecords
    };
  }, [
    initialInvestment, 
    monthlyContribution, 
    dividendYield, 
    dividendGrowthRate, 
    ipcaRate, 
    years, 
    reinvestDividends, 
    viewRealPurchasingPower, 
    stockPrice
  ]);

  const displayedBalance = viewRealPurchasingPower ? simulation.finalRealBalance : simulation.finalNominalBalance;
  const displayedMonthlyDiv = viewRealPurchasingPower ? simulation.finalRealMonthlyDiv : simulation.finalNominalMonthlyDiv;

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <div className="pt-1 pb-2 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-serif font-medium text-[1.75rem] leading-tight text-zinc-900">
            Projeção de juros compostos & bola de neve
          </h2>
          <p className="text-xs text-zinc-500 max-w-2xl mt-1">
            Simule o acúmulo de patrimônio descontando a inflação real (IPCA), descubra seu <strong>Número mágico</strong> e saiba quando atingirá a independência financeira em dividendos.
          </p>
        </div>

        {/* Inflation Toggle */}
        <div className="flex items-center gap-2 bg-zinc-100 p-1 rounded-lg border border-zinc-200">
          <button
            onClick={() => setViewRealPurchasingPower(true)}
            className={`px-3 py-1.5 rounded text-xs font-mono font-bold transition-all flex items-center gap-1.5 ${
              viewRealPurchasingPower 
                ? 'bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-200' 
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Poder de compra real (descontado IPCA)
          </button>
          <button
            onClick={() => setViewRealPurchasingPower(false)}
            className={`px-3 py-1.5 rounded text-xs font-mono font-bold transition-all ${
              !viewRealPurchasingPower 
                ? 'bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-200' 
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Valores nominais
          </button>
        </div>
      </div>

      {/* Main Simulator Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Inputs Column */}
        <div className="lg:col-span-5 bg-white data-grid-border p-6 rounded-xl space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
            <h3 className="font-semibold tracking-tight text-lg text-zinc-900">Parâmetros da simulação</h3>
            <span className="text-xs text-zinc-400 font-semibold">
              Ativo base: {currentStock?.ticker || "B3"}
            </span>
          </div>

          <div>
            <div className="flex justify-between mb-1.5">
              <span className="text-xs font-semibold text-zinc-500">Aporte inicial</span>
              <span className="text-xs font-mono font-bold text-zinc-900">R$ {initialInvestment.toLocaleString('pt-BR')}</span>
            </div>
            <input 
              type="range" 
              min="0" 
              max="200000" 
              step="1000"
              value={initialInvestment}
              onChange={(e) => setInitialInvestment(Number(e.target.value))}
              className="w-full accent-emerald-600 h-1"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1.5">
              <span className="text-xs font-semibold text-zinc-500">Aporte mensal</span>
              <span className="text-xs font-mono font-bold text-zinc-900">R$ {monthlyContribution.toLocaleString('pt-BR')}/mês</span>
            </div>
            <input 
              type="range" 
              min="100" 
              max="20000" 
              step="100"
              value={monthlyContribution}
              onChange={(e) => setMonthlyContribution(Number(e.target.value))}
              className="w-full accent-emerald-600 h-1"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1.5">
              <span className="text-xs font-semibold text-zinc-500">Dividend yield inicial (% a.a.)</span>
              <span className="text-xs font-mono font-bold text-emerald-700">{dividendYield}% a.a.</span>
            </div>
            <input 
              type="range" 
              min="3" 
              max="16" 
              step="0.5"
              value={dividendYield}
              onChange={(e) => setDividendYield(Number(e.target.value))}
              className="w-full accent-emerald-600 h-1"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-xs font-semibold text-zinc-500" title="Valorização anual esperada das cotações e dos proventos">Crescimento</span>
                <span className="text-xs font-mono font-bold text-zinc-900">{dividendGrowthRate}% a.a.</span>
              </div>
              <input 
                type="range" 
                min="0" 
                max="12" 
                step="0.5"
                value={dividendGrowthRate}
                onChange={(e) => setDividendGrowthRate(Number(e.target.value))}
                className="w-full accent-emerald-600 h-1"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-xs font-semibold text-zinc-500">Inflação IPCA</span>
                <span className="text-xs font-mono font-bold text-amber-700">{ipcaRate}% a.a.</span>
              </div>
              <input 
                type="range" 
                min="2" 
                max="10" 
                step="0.5"
                value={ipcaRate}
                onChange={(e) => setIpcaRate(Number(e.target.value))}
                className="w-full accent-amber-600 h-1"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between mb-1.5">
              <span className="text-xs font-semibold text-zinc-500">Prazo de acúmulo</span>
              <span className="text-xs font-mono font-bold text-zinc-900">{years} anos</span>
            </div>
            <input 
              type="range" 
              min="2" 
              max="35" 
              step="1"
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
              className="w-full accent-emerald-600 h-1"
            />
          </div>

          <div className="pt-3 border-t border-zinc-100 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-zinc-800 block">Reinvestir proventos (bola de neve)</span>
              <span className="text-[10px] text-zinc-400">Juros sobre juros exponencial</span>
            </div>
            <button 
              onClick={() => setReinvestDividends(!reinvestDividends)}
              role="switch" aria-checked={reinvestDividends} aria-label="Reinvestir proventos"
              className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                reinvestDividends ? 'bg-emerald-600' : 'bg-zinc-200'
              }`}
            >
              <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                reinvestDividends ? 'translate-x-5' : 'translate-x-0'
              }`} />
            </button>
          </div>
        </div>

        {/* Right Output & Highlights Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white data-grid-border p-4 rounded-xl">
              <span className="text-xs text-zinc-400 font-semibold block mb-1">
                {viewRealPurchasingPower ? 'Patrimônio real (IPCA)' : 'Patrimônio nominal'}
              </span>
              <span className="font-mono text-2xl font-bold text-zinc-900 block">
                R$ {displayedBalance.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
              </span>
              <span className="text-[10px] font-mono text-emerald-700 font-bold block mt-1">
                {viewRealPurchasingPower ? `Descontada inflação de ${ipcaRate}% a.a.` : 'Valor bruto futuro'}
              </span>
            </div>

            <div className="bg-white data-grid-border p-4 rounded-xl">
              <span className="text-xs text-zinc-400 font-semibold block mb-1">
                {viewRealPurchasingPower ? 'Renda real por mês' : 'Renda nominal por mês'}
              </span>
              <span className="font-mono text-2xl font-bold text-emerald-700 block">
                R$ {displayedMonthlyDiv.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
              </span>
              <span className="text-[10px] font-mono text-zinc-400 block mt-1">
                Paga mensalmente sem vender ativos
              </span>
            </div>

            <div className="bg-white data-grid-border p-4 rounded-xl">
              <span className="text-xs text-zinc-400 font-semibold block mb-1">
                Total aportado do bolso
              </span>
              <span className="font-mono text-2xl font-bold text-zinc-500 block">
                R$ {simulation.totalInvested.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}
              </span>
              <span className="text-[10px] font-mono text-zinc-400 block mt-1">
                Seu esforço direto de poupança
              </span>
            </div>
          </div>

          {/* Evolução ano a ano (os dados já eram calculados, mas não havia gráfico) */}
          <div className="bg-white data-grid-border p-5 rounded-xl">
            <h4 className="font-semibold tracking-tight text-base text-zinc-900">Evolução do patrimônio</h4>
            <p className="text-xs text-zinc-500 mb-3">
              {viewRealPurchasingPower ? 'Em poder de compra de hoje (descontada a inflação).' : 'Em valores nominais.'} Passe o dedo ou o mouse para ver a renda de cada ano.
            </p>
            <div className="h-64" role="img" aria-label={'Gráfico da evolução do patrimônio em ' + years + ' anos'}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={simulation.records} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="csFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART.bazin} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={CHART.bazin} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="year" tick={axisTick} axisLine={false} tickLine={false} tickFormatter={v => v + 'a'} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} width={52}
                    tickFormatter={v => (v >= 1e6 ? num((v / 1e6), 1) + 'M' : Math.round(v / 1000) + 'k')} />
                  <Tooltip contentStyle={tooltipStyle}
                    labelFormatter={l => 'Ano ' + l}
                    formatter={(v: number, n: string, item: any) => {
                      if (n === 'patrimonio') {
                        const renda = viewRealPurchasingPower ? item.payload.realMonthlyDiv : item.payload.nominalMonthlyDiv;
                        return [brl(v, 0) + ', renda de ' + brl(renda, 0) + '/mês', 'Patrimônio'];
                      }
                      return [brl(v, 0), 'Do seu bolso'];
                    }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }}
                    formatter={v => (v === 'patrimonio' ? 'Patrimônio' : 'Do seu bolso')} />
                  <Area type="monotone" name="patrimonio" dataKey={viewRealPurchasingPower ? 'realBalance' : 'nominalBalance'}
                    stroke={CHART.bazin} strokeWidth={2} fill="url(#csFill)" />
                  <Area type="monotone" name="investido" dataKey="totalInvested" stroke={CHART.neutral} strokeDasharray="4 3" fill="none" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Magic Number Card */}
          <div className="bg-amber-50/60 text-zinc-900 p-5 rounded-lg border border-amber-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-amber-100 mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <h4 className="font-semibold tracking-tight text-base">O número mágico dos dividendos ({currentStock?.ticker || "Ativo"})</h4>
              </div>
              <span className="text-xs font-semibold text-amber-600 bg-amber-100 px-2 py-0.5 rounded">
                Efeito bola de neve
              </span>
            </div>

            <p className="text-xs text-zinc-600 leading-relaxed mb-4">
              O <strong>Número mágico</strong> ocorre quando os dividendos mensais pagos por uma ação são suficientes para comprar <strong>1 nova ação todo mês</strong> automaticamente sem tirar dinheiro do seu bolso.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
              <div className="bg-white p-3 rounded-lg border border-zinc-200">
                <span className="text-xs text-zinc-400 block">Cotas necessárias</span>
                <span className="text-base font-bold text-zinc-900">{magicNumberShares} ações</span>
              </div>
              <div className="bg-white p-3 rounded-lg border border-zinc-200">
                <span className="text-xs text-zinc-400 block">Custo estimado</span>
                <span className="text-base font-bold text-emerald-600">{brl(magicNumberCost)}</span>
              </div>
              <div className="bg-white p-3 rounded-lg border border-zinc-200">
                <span className="text-xs text-zinc-400 block">Momento de atingimento</span>
                <span className="text-base font-bold text-amber-600">
                  {simulation.monthMagicNumberReached 
                    ? `Mês ${simulation.monthMagicNumberReached} (~${Math.ceil(simulation.monthMagicNumberReached / 12)} anos)`
                    : 'Aumente o prazo ou aporte'}
                </span>
              </div>
            </div>
          </div>

          {/* Milestones Target Progress */}
          <div className="bg-white data-grid-border p-5 rounded-xl">
            <h4 className="font-semibold tracking-tight text-base text-zinc-900 mb-1">
              Marcos de renda passiva mensal (poder de compra real)
            </h4>
            <p className="text-xs text-zinc-400 mb-4">
              Tempo para atingir metas de renda com base no seu ritmo de aporte
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div className="bg-zinc-50 border border-zinc-200 p-3 rounded-lg">
                <span className="text-xs text-zinc-500 font-semibold block">1 Salário Mínimo</span>
                <span className="text-sm font-bold text-zinc-900 block mt-0.5">R$ 1.518/mês</span>
                <span className="text-[10px] text-emerald-700 font-bold block mt-1">
                  {simulation.milestoneSalaryMonth ? `${Math.ceil(simulation.milestoneSalaryMonth / 12)}º ano` : 'Em mais anos'}
                </span>
              </div>

              <div className="bg-zinc-50 border border-zinc-200 p-3 rounded-lg">
                <span className="text-xs text-zinc-500 font-semibold block">R$ 3.000 / mês</span>
                <span className="text-sm font-bold text-zinc-900 block mt-0.5">Básico sólido</span>
                <span className="text-[10px] text-emerald-700 font-bold block mt-1">
                  {simulation.milestone3kMonth ? `${Math.ceil(simulation.milestone3kMonth / 12)}º ano` : 'Em mais anos'}
                </span>
              </div>

              <div className="bg-zinc-50 border border-zinc-200 p-3 rounded-lg">
                <span className="text-xs text-zinc-500 font-semibold block">R$ 5.000 / mês</span>
                <span className="text-sm font-bold text-zinc-900 block mt-0.5">Independência</span>
                <span className="text-[10px] text-emerald-700 font-bold block mt-1">
                  {simulation.milestone5kMonth ? `${Math.ceil(simulation.milestone5kMonth / 12)}º ano` : 'Em mais anos'}
                </span>
              </div>

              <div className="bg-zinc-50 border border-zinc-200 p-3 rounded-lg">
                <span className="text-xs text-zinc-500 font-semibold block">R$ 10.000 / mês</span>
                <span className="text-sm font-bold text-zinc-900 block mt-0.5">Liberdade plena</span>
                <span className="text-[10px] text-emerald-700 font-bold block mt-1">
                  {simulation.milestone10kMonth ? `${Math.ceil(simulation.milestone10kMonth / 12)}º ano` : 'Em mais anos'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
