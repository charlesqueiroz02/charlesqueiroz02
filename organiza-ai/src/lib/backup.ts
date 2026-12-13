import { useSyncExternalStore } from 'react';
import type { AppData } from './types';

/**
 * Backup e proteção dos dados guardados no aparelho.
 * - Lembra de fazer backup quando há alterações sem backup há mais de 7 dias
 *   (ou logo que surgem os primeiros dados, se nunca houve backup).
 * - Pede ao navegador armazenamento "persistente": sem isso, ele pode apagar
 *   os dados do site sozinho quando o celular fica sem espaço.
 */

const KEY = 'organiza-ai:backup';
const DAY = 86_400_000;
export const REMIND_AFTER_DAYS = 7;
const SNOOZE_DAYS = 3;

export interface BackupState {
  /** Última alteração nos dados (ms) */
  changedAt: number;
  /** Último backup feito (ms); 0 = nunca */
  backupAt: number;
  /** "Lembrar depois" até (ms) */
  snoozeUntil: number;
}

const EMPTY: BackupState = { changedAt: 0, backupAt: 0, snoozeUntil: 0 };
let cache: BackupState | null = null;
const listeners = new Set<() => void>();

function read(): BackupState {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    cache = { ...EMPTY, ...(v && typeof v === 'object' ? v : {}) };
  } catch {
    cache = { ...EMPTY };
  }
  return cache!;
}

function write(patch: Partial<BackupState>) {
  cache = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch { /* armazenamento cheio: o lembrete apenas não fica salvo */ }
  listeners.forEach(l => l());
}

export const markChanged = (now = Date.now()) => write({ changedAt: now });
export const markBackedUp = (now = Date.now()) => write({ backupAt: now, snoozeUntil: 0 });
export const snoozeReminder = (now = Date.now()) => write({ snoozeUntil: now + SNOOZE_DAYS * DAY });

/** Deve lembrar? Só quando existem dados alterados depois do último backup. */
export function needsBackup(s: BackupState, hasData: boolean, now = Date.now()): boolean {
  if (!hasData || s.changedAt <= s.backupAt || now < s.snoozeUntil) return false;
  if (!s.backupAt) return true;
  return now - s.backupAt >= REMIND_AFTER_DAYS * DAY;
}

export const daysSince = (ms: number, now = Date.now()) => (ms ? Math.floor((now - ms) / DAY) : null);

export function useBackupState(): BackupState {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    read,
  );
}

/**
 * Gera o arquivo de backup. No celular, abre o "Compartilhar" (salvar no Drive, mandar por e-mail…);
 * no computador, baixa o arquivo. Só marca como feito se a pessoa não cancelar.
 */
export async function saveBackup(data: AppData): Promise<'compartilhado' | 'baixado' | 'cancelado'> {
  const name = `organiza-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  if (mobile && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Backup do Organiza AI' });
      markBackedUp();
      return 'compartilhado';
    } catch (e: any) {
      if (e?.name === 'AbortError') return 'cancelado';
      // Compartilhar falhou por outro motivo: cai no download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  markBackedUp();
  return 'baixado';
}

export type Persistence = 'ativa' | 'negada' | 'indisponivel';

let asked: Promise<Persistence> | null = null;

/** Pede ao navegador para não apagar os dados sozinho. Não impede a pessoa de limpá-los manualmente. */
export function requestPersistence(): Promise<Persistence> {
  // Uma vez por sessão: no Firefox o pedido pode abrir uma pergunta para a pessoa
  return (asked ??= askPersistence());
}

export async function persistenceStatus(): Promise<Persistence> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storage?.persisted) return 'indisponivel';
  try {
    return (await storage.persisted()) ? 'ativa' : 'negada';
  } catch {
    return 'indisponivel';
  }
}

async function askPersistence(): Promise<Persistence> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storage?.persist || !storage.persisted) return 'indisponivel';
  try {
    if (await storage.persisted()) return 'ativa';
    return (await storage.persist()) ? 'ativa' : 'negada';
  } catch {
    return 'indisponivel';
  }
}
