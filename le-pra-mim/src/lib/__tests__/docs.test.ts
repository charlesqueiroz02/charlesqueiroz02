import { describe, expect, it } from 'vitest';
import { classify } from '../classify';
import { extract, formatDate, maskSensitive } from '../extract';
import { summarize, summaryToSpeech } from '../summary';
import { cleanText, splitSentences } from '../text';

const TODAY = new Date(2026, 11, 3); // 03/12/2026

const CONTA_LUZ = cleanText(`ENEL DISTRIBUIÇÃO SÃO PAULO
CONTA DE ENERGIA ELÉTRICA
Cliente: MARIA DA SILVA   CPF: 123.456.789-09
Referência 11/2026
Consumo do mês: 250 kWh
Seu consumo foi 20% acima do mês anterior.
Bandeira tarifária: amarela
Vencimento
15/12/2026
TOTAL A PAGAR
R$ 187,43
34191.79001 01043.510047 91020.150008 1 12340000018743`);

const BULA = cleanText(`DIPIRONA MONOIDRATADA 500 mg
Comprimidos
PARA QUE ESTE MEDICAMENTO É INDICADO?
Este medicamento é indicado como analgésico e antitérmico.
COMO DEVO USAR ESTE MEDICAMENTO?
Adultos: 1 a 2 comprimidos até 4 vezes ao dia.
CONTRAINDICAÇÕES
Não use se tiver alergia à dipirona.
REAÇÕES ADVERSAS
Reações alérgicas na pele.
Farmacêutico responsável: Dr. João`);

const GOLPE = cleanText(`Prezado cliente do Banco,
Sua conta será bloqueada em até 24h.
Para evitar o bloqueio, informe sua senha e o código de segurança no link www.banco-seguro-atualiza.com`);

const CARDAPIO = cleanText(`CARDÁPIO
Pastel de carne 12,00
Pastel de queijo 11,50
Coxinha 8,00
Suco de laranja 9,00
Refrigerante lata 7,00
Pudim 10,00`);

describe('texto', () => {
  it('junta palavras partidas e divide frases sem cortar abreviações', () => {
    expect(cleanText('venci-\nmento')).toBe('vencimento');
    expect(splitSentences('Fale com o Dr. Paulo. Valor de 1.234,00 reais. Ok')).toEqual([
      'Fale com o Dr. Paulo.',
      'Valor de 1.234,00 reais.',
      'Ok',
    ]);
  });
});

describe('extração', () => {
  it('lê valor, vencimento, consumo e variação da conta de luz', () => {
    const x = extract(CONTA_LUZ);
    expect(x.total?.value).toBe(187.43);
    expect(formatDate(x.dueDate!)).toBe('15/12/2026');
    expect(x.consumption).toEqual({ value: 250, unit: 'kWh' });
    expect(x.percentChange).toEqual({ value: 20, direction: 'acima' });
    expect(x.referenceMonth).toBe('11/2026');
    expect(x.hasCpf).toBe(true);
    expect(x.barcode).toBeTruthy();
  });

  it('consumo em metros cúbicos', () => {
    expect(extract('Consumo: 12 m³').consumption).toEqual({ value: 12, unit: 'm³' });
  });

  it('valor com milhar e valor na mesma linha do rótulo', () => {
    expect(extract('Valor do documento: R$ 1.234,56').total?.value).toBe(1234.56);
    expect(extract('Total 2.000,00').total?.value).toBe(2000);
  });

  it('ignora datas impossíveis', () => {
    expect(extract('Vencimento 31/02/2026').dueDate).toBeUndefined();
  });

  it('mascara CPF e cartão', () => {
    const m = maskSensitive('CPF 123.456.789-09 cartão 4111 1111 1111 1234 CPF: 12345678909');
    expect(m).toContain('***.***.***-09');
    expect(m).toContain('**** **** **** 1234');
    expect(m).toContain('CPF: *********09');
    expect(m).not.toContain('123.456');
  });
});

describe('classificação', () => {
  it.each([
    [CONTA_LUZ, 'luz'],
    [BULA, 'bula'],
    [CARDAPIO, 'cardapio'],
    ['SABESP - Conta de água e esgoto. Consumo 12 m³. Vencimento 10/01/2027 Total a pagar R$ 98,10', 'agua'],
    ['Fatura do cartão de crédito. Pagamento mínimo R$ 150,00. Limite disponível R$ 3.000,00', 'cartao'],
    ['NOTIFICAÇÃO DE AUTUAÇÃO - Auto de infração. DETRAN-SP. Placa do veículo ABC1D23', 'multa'],
    ['HEMOGRAMA COMPLETO Hemoglobina 13,5 g/dL Valores de referência: 12,0 a 16,0', 'exame'],
    ['PROIBIDO ESTACIONAR', 'aviso'],
  ])('%#', (text, type) => {
    expect(classify(text).type).toBe(type);
  });
});

describe('resumo local', () => {
  it('conta de luz em 2 frases com o essencial', () => {
    const s = summarize(CONTA_LUZ, TODAY);
    expect(s.type).toBe('luz');
    expect(s.sentences[0]).toBe('Conta de luz de R$ 187,43, vencimento em 15/12/2026.');
    expect(s.sentences[1]).toBe('Consumo de 250 kWh, 20% acima do período anterior.');
    expect(s.highlights.map((h) => h.label)).toEqual(['Valor', 'Vencimento', 'Referência', 'Consumo']);
  });

  it('avisa quando o vencimento já passou ou está próximo', () => {
    expect(summarize(CONTA_LUZ, new Date(2026, 11, 20)).warnings[0]).toMatch(/já passou/);
    expect(summarize(CONTA_LUZ, new Date(2026, 11, 14)).sentences[0]).toMatch(/amanhã/);
  });

  it('bula: indicação, modo de usar e aviso', () => {
    const s = summarize(BULA, TODAY);
    expect(s.sentences).toContain('Indicação: Este medicamento é indicado como analgésico e antitérmico.');
    expect(s.sentences.some((x) => x.startsWith('Como usar: Adultos: 1 a 2 comprimidos'))).toBe(true);
    expect(s.warnings[0]).toMatch(/médico ou farmacêutico/);
  });

  it('detecta golpe que pede senha', () => {
    const s = summarize(GOLPE, TODAY);
    expect(s.warnings[0]).toMatch(/golpe/);
  });

  it('cardápio: quantidade e faixa de preço', () => {
    const s = summarize(CARDAPIO, TODAY);
    expect(s.sentences[0]).toBe('Cardápio com 6 itens com preço.');
    expect(s.sentences[1]).toBe('Os preços vão de R$ 7,00 a R$ 12,00.');
    expect(s.sentences[2]).toBe('Alguns itens: Pastel de carne, Pastel de queijo, Coxinha.');
  });

  it('texto vazio não quebra', () => {
    expect(summaryToSpeech(summarize('', TODAY))).toMatch(/Não encontrei texto/);
  });
});
