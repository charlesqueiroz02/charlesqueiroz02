/** Utilidades de texto: limpeza do OCR e divisão em frases. */

/** Limpa o texto vindo do OCR/PDF sem mudar o conteúdo. */
export function cleanText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    // palavra quebrada no fim da linha: "venci-\nmento" -> "vencimento"
    .replace(/([a-zà-ú])-\n([a-zà-ú])/gi, '$1$2')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Linhas não vazias. */
export function lines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

const ABBREVIATIONS = /\b(sr|sra|dr|dra|prof|av|r|nº|n|no|tel|ltda|cia|etc|obs|ref|art|inc|pág|pag|aprox|máx|mín)\.$/i;

/**
 * Divide o texto em frases curtas para leitura em voz alta e destaque.
 * Linhas soltas (títulos, itens de lista) viram frases próprias.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const block of text.split(/\n{2,}/)) {
    const ls = lines(block);
    // Junta linhas que claramente continuam a frase anterior (começam com minúscula)
    const merged: string[] = [];
    for (const l of ls) {
      const prev = merged[merged.length - 1];
      if (prev && /^[a-zà-ú(]/.test(l) && !/[.:;!?]$/.test(prev)) merged[merged.length - 1] = `${prev} ${l}`;
      else merged.push(l);
    }
    for (const para of merged) {
      let buf = '';
      const parts = para.split(/(?<=[.!?;])\s+/);
      for (const p of parts) {
        buf = buf ? `${buf} ${p}` : p;
        // não corta em abreviações nem em números como "1.234"
        if (ABBREVIATIONS.test(buf) || /\d\.$/.test(buf)) continue;
        out.push(buf.trim());
        buf = '';
      }
      if (buf.trim()) out.push(buf.trim());
    }
  }
  return out.filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** Remove acentos e baixa a caixa, para comparar palavras-chave. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Corta um texto em até `max` caracteres, sem partir palavras. */
export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:\s]+$/, '')}…`;
}
