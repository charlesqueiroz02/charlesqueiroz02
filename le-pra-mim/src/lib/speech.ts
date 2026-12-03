/**
 * Leitura em voz alta com a voz nativa do aparelho (Web Speech API): sem custo e sem enviar
 * o texto a servidores. Lê frase a frase, o que permite destacar a frase atual, voltar,
 * avançar e pausar de forma confiável (o pause() nativo falha em vários Androids).
 */
import { maskSensitive } from './extract';

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Ajusta o texto para soar natural em voz alta: dinheiro, datas, unidades e siglas. */
export function toSpeech(text: string, opts: { hideDocNumbers?: boolean } = {}): string {
  let t = opts.hideDocNumbers ? maskSensitive(text) : text;
  t = t
    .replace(/\*{3}\.\*{3}\.\*{3}-(\d{2})/g, 'CPF com final $1')
    .replace(/\*{4} \*{4} \*{4} (\d{4})/g, 'cartão com final $1')
    .replace(/R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/g, (_m, int: string, cents?: string) => {
      const n = int.replace(/\./g, '');
      const reais = n === '1' ? '1 real' : `${n} reais`;
      const c = cents ? parseInt(cents.padEnd(2, '0'), 10) : 0;
      if (!c) return reais;
      return `${reais} e ${c} ${c === 1 ? 'centavo' : 'centavos'}`;
    })
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m, d: string, mo: string, y: string) => {
      const mi = +mo - 1;
      if (mi < 0 || mi > 11 || +d < 1 || +d > 31) return m;
      return `${+d === 1 ? 'primeiro' : +d} de ${MONTHS[mi]} de ${y}`;
    })
    .replace(/\b(0?[1-9]|1[0-2])\/(20\d{2})\b/g, (_m, mo: string, y: string) => `${MONTHS[+mo - 1]} de ${y}`)
    .replace(/(\d)\s?kWh\b/gi, '$1 quilowatts-hora')
    .replace(/(\d)\s?(m³|m3)(?![\p{L}\d])/gu, '$1 metros cúbicos')
    .replace(/(\d)\s?mg\b/gi, '$1 miligramas')
    .replace(/(\d)\s?ml\b/gi, '$1 mililitros')
    .replace(/(\d)\s?GB\b/g, '$1 gigabytes')
    .replace(/(\d)\s?%/g, '$1 por cento')
    .replace(/\bnº\s?/gi, 'número ')
    .replace(/\bDr\.\s/g, 'Doutor ')
    .replace(/\bDra\.\s/g, 'Doutora ')
    .replace(/\bSr\.\s/g, 'Senhor ')
    .replace(/\bSra\.\s/g, 'Senhora ')
    .replace(/\bAv\.\s/g, 'Avenida ')
    // sequências de pontos, traços e sublinhados (pontilhados de formulário)
    .replace(/[._\-=*]{3,}/g, ' ');
  return t.replace(/\s{2,}/g, ' ').trim();
}

/** Corta frases longas demais (alguns motores de voz param após ~15 s). */
export function chunkForSpeech(sentences: string[], max = 220): string[] {
  const out: string[] = [];
  for (const s of sentences) {
    if (s.length <= max) {
      out.push(s);
      continue;
    }
    let rest = s;
    while (rest.length > max) {
      const slice = rest.slice(0, max);
      const cut = Math.max(slice.lastIndexOf(', '), slice.lastIndexOf('; '), slice.lastIndexOf(' '));
      const at = cut > max * 0.4 ? cut + 1 : max;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/** Vozes em português, com pt-BR primeiro. Algumas plataformas carregam a lista com atraso. */
export function getPortugueseVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!speechSupported()) return Promise.resolve([]);
  const pick = () =>
    speechSynthesis
      .getVoices()
      .filter((v) => /^pt/i.test(v.lang))
      .sort((a, b) => Number(/pt[-_]BR/i.test(b.lang)) - Number(/pt[-_]BR/i.test(a.lang)) || Number(b.localService) - Number(a.localService));
  const now = pick();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => resolve(pick());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
  });
}

export type PlayerState = 'idle' | 'playing' | 'paused';

export interface PlayerEvents {
  onIndex?: (i: number) => void;
  onState?: (s: PlayerState) => void;
}

export class Reader {
  private items: string[] = [];
  private index = 0;
  private state: PlayerState = 'idle';
  private token = 0;
  rate = 1;
  voiceURI: string | null = null;
  hideDocNumbers = true;

  constructor(private events: PlayerEvents = {}) {}

  get current() {
    return this.index;
  }

  get status() {
    return this.state;
  }

  load(items: string[]) {
    this.stop();
    this.items = items;
    this.index = 0;
  }

  private setState(s: PlayerState) {
    this.state = s;
    this.events.onState?.(s);
  }

  private speakCurrent() {
    const token = ++this.token;
    speechSynthesis.cancel();
    if (this.index >= this.items.length) {
      this.index = 0;
      this.setState('idle');
      this.events.onIndex?.(-1);
      return;
    }
    this.events.onIndex?.(this.index);
    const u = new SpeechSynthesisUtterance(toSpeech(this.items[this.index], { hideDocNumbers: this.hideDocNumbers }));
    u.lang = 'pt-BR';
    u.rate = this.rate;
    const voice = this.voiceURI ? speechSynthesis.getVoices().find((v) => v.voiceURI === this.voiceURI) : undefined;
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    const next = () => {
      if (token !== this.token || this.state !== 'playing') return;
      this.index++;
      this.speakCurrent();
    };
    u.onend = next;
    u.onerror = (e) => {
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      next();
    };
    speechSynthesis.speak(u);
  }

  play(from?: number) {
    if (!speechSupported() || !this.items.length) return;
    if (from !== undefined) this.index = Math.max(0, Math.min(from, this.items.length - 1));
    this.setState('playing');
    this.speakCurrent();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.token++;
    speechSynthesis.cancel();
    this.setState('paused');
  }

  toggle() {
    if (this.state === 'playing') this.pause();
    else this.play();
  }

  next() {
    if (this.index < this.items.length - 1) this.jump(this.index + 1);
  }

  prev() {
    this.jump(Math.max(0, this.index - 1));
  }

  jump(i: number) {
    this.index = i;
    if (this.state === 'playing') this.speakCurrent();
    else this.events.onIndex?.(i);
  }

  setRate(r: number) {
    this.rate = r;
    if (this.state === 'playing') this.speakCurrent(); // aplica na hora, repetindo a frase atual
  }

  stop() {
    this.token++;
    if (speechSupported()) speechSynthesis.cancel();
    this.index = 0;
    if (this.state !== 'idle') this.setState('idle');
    this.events.onIndex?.(-1);
  }
}
