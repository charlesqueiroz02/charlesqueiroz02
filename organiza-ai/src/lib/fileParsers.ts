import type { RawTx } from './transactions.js';

/**
 * Leitura local (sem IA) de CSV e OFX — formatos que quase todo banco exporta.
 * PDF e foto vão para a IA; CSV/OFX são lidos aqui mesmo, no aparelho.
 */

/** "R$ -1.234,56", "1234.56", "(45,90)", "45,90 D" → número */
export function parseBRNumber(input: string): number {
  let s = input.trim();
  if (!s) return NaN;
  let negative = /^\(.*\)$/.test(s) || /^-|-$|\sD$|^D\s/i.test(s);
  if (/\sC$/i.test(s)) negative = false;
  s = s.replace(/[()R$\sDC+-]/gi, '');
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? (negative ? -n : n) : NaN;
}

/** "05/03/2026", "5/3/26", "2026-03-05", "20260305" → "2026-03-05" */
export function parseDate(input: string): string {
  const s = input.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return '';
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === sep && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map(c => c.trim());
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * CSV de banco: acha sozinho as colunas de data, descrição e valor (ou entrada/saída).
 * `invertSign`: faturas de cartão costumam listar compras como valores positivos.
 */
export function parseCsv(text: string, invertSign = false): RawTx[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  const headerIdx = lines.findIndex(l => /data|date/i.test(l));
  const header = lines[Math.max(0, headerIdx)];
  const sep = [';', ',', '\t'].sort((a, b) => header.split(b).length - header.split(a).length)[0];
  const cols = splitCsvLine(header, sep).map(norm);
  const find = (re: RegExp) => cols.findIndex(c => re.test(c));
  const iDate = find(/^data|date|dt/);
  const iDesc = find(/descri|historico|lancamento|estabelecimento|title|memo|detalhe/);
  const iAmount = find(/^valor|amount|quantia|montante|^value/);
  const iIn = find(/entrada|credito/);
  const iOut = find(/saida|debito/);
  if (iDate < 0 || (iAmount < 0 && iIn < 0 && iOut < 0)) return [];

  const rows: RawTx[] = [];
  for (const line of lines.slice(Math.max(0, headerIdx) + 1)) {
    const c = splitCsvLine(line, sep);
    const date = parseDate(c[iDate] ?? '');
    let amount = NaN;
    if (iAmount >= 0) amount = parseBRNumber(c[iAmount] ?? '');
    else {
      const inV = parseBRNumber(c[iIn] ?? '');
      const outV = parseBRNumber(c[iOut] ?? '');
      amount = (Number.isFinite(inV) ? Math.abs(inV) : 0) - (Number.isFinite(outV) ? Math.abs(outV) : 0);
    }
    if (!date || !Number.isFinite(amount)) continue;
    const description = iDesc >= 0 ? c[iDesc] : c.filter((_, i) => i !== iDate && i !== iAmount).join(' ');
    rows.push({ date, description, amount: invertSign ? -amount : amount });
  }
  return rows;
}

/** OFX (SGML ou XML): blocos <STMTTRN> com DTPOSTED, TRNAMT e MEMO/NAME. */
export function parseOfx(text: string): RawTx[] {
  const rows: RawTx[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  const tag = (b: string, name: string) => b.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'))?.[1]?.trim() ?? '';
  for (const b of blocks) {
    const date = parseDate(tag(b, 'DTPOSTED'));
    const amount = Number(tag(b, 'TRNAMT').replace(',', '.'));
    const description = tag(b, 'MEMO') || tag(b, 'NAME');
    if (date && Number.isFinite(amount)) rows.push({ date, description, amount });
  }
  return rows;
}
