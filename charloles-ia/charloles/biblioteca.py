"""Biblioteca: livros e documentos inteiros para a Charloles consultar.

Em vez de decorar um livro (treino), ela guarda o livro numa "estante" e, a cada
pergunta, procura os trechos certos e lê antes de responder. Não esquece, não precisa
treinar e cita a fonte (título e página).

- Lê PDF, DOCX, TXT e MD.
- Divide em trechos de ~150 palavras (com sobreposição, para não cortar ideias).
- Busca com o índice de texto completo do SQLite (FTS5 + BM25): rápido mesmo com
  milhares de livros, ignora acentos e maiúsculas.
"""
from __future__ import annotations

import re
import sqlite3
import time
import zipfile
from dataclasses import dataclass
from pathlib import Path
from xml.etree import ElementTree

from .memoria import TAMANHO_RAIZ, normalizar, raizes

FORMATOS = {".pdf", ".docx", ".txt", ".md"}


# ------------------------------------------------------------------ extração
def extrair_paginas(caminho: str | Path) -> list[tuple[int | None, str]]:
    """Devolve [(página, texto)]. Página é None quando o formato não tem páginas."""
    p = Path(caminho)
    ext = p.suffix.lower()
    if ext in {".txt", ".md"}:
        return [(None, p.read_text(encoding="utf-8", errors="ignore"))]
    if ext == ".pdf":
        try:
            from pypdf import PdfReader
        except ImportError as e:
            raise RuntimeError("Para ler PDF instale: pip install pypdf") from e
        leitor = PdfReader(str(p))
        return [(i + 1, pagina.extract_text() or "") for i, pagina in enumerate(leitor.pages)]
    if ext == ".docx":
        ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        with zipfile.ZipFile(p) as z:
            raiz = ElementTree.fromstring(z.read("word/document.xml"))
        paragrafos = ["".join(t.text or "" for t in par.iter(ns + "t")) for par in raiz.iter(ns + "p")]
        return [(None, "\n".join(paragrafos))]
    raise ValueError(f"Formato não suportado: {ext}. Use: {', '.join(sorted(FORMATOS))}")


def extrair_texto(caminho: str | Path) -> str:
    return "\n\n".join(t for _, t in extrair_paginas(caminho))


def _limpar(texto: str) -> str:
    texto = re.sub(r"-\n(\w)", r"\1", texto)          # junta palavras hifenizadas no fim da linha
    texto = re.sub(r"[ \t]*\n[ \t]*(?!\n)", " ", texto)  # quebra de linha simples vira espaço
    return re.sub(r"\s+", " ", texto).strip()


def dividir_em_trechos(paginas: list[tuple[int | None, str]], palavras: int = 150,
                       sobreposicao: int = 30) -> list[tuple[int | None, str]]:
    """Trechos de até `palavras` palavras, com sobreposição.

    Um trecho nunca atravessa a virada de página: assim a citação ("p. 12") é sempre
    a página exata de onde a frase saiu.
    """
    trechos = []
    passo = max(1, palavras - sobreposicao)
    for pagina, texto in paginas:
        ws = _limpar(texto).split()
        for i in range(0, len(ws), passo):
            bloco = ws[i:i + palavras]
            if len(bloco) < 10 and i > 0:  # resto mínimo: já está na sobreposição anterior
                break
            trechos.append((pagina, " ".join(bloco)))
            if i + palavras >= len(ws):
                break
    return trechos


def separar_frases(texto: str) -> list[str]:
    return [f.strip() for f in re.split(r"(?<=[.!?;])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9\"'“(])", texto) if f.strip()]


# ------------------------------------------------------------------- estante
@dataclass
class Trecho:
    documento: str
    pagina: int | None
    texto: str

    def citacao(self) -> str:
        return f"«{self.documento}»" + (f", p. {self.pagina}" if self.pagina else "")


class Biblioteca:
    def __init__(self, caminho: str | Path) -> None:
        Path(caminho).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(caminho), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS documentos (
                id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, arquivo TEXT, paginas INTEGER,
                trechos INTEGER, palavras INTEGER, criado REAL);
            CREATE VIRTUAL TABLE IF NOT EXISTS trechos USING fts5(
                texto, documento_id UNINDEXED, pagina UNINDEXED,
                tokenize = 'unicode61 remove_diacritics 2');
            """
        )
        self.db.commit()

    def adicionar(self, caminho: str | Path, titulo: str | None = None) -> dict:
        p = Path(caminho)
        paginas = extrair_paginas(p)
        trechos = dividir_em_trechos(paginas)
        if not trechos:
            raise ValueError(
                f"Não encontrei texto em {p.name}. Se for um PDF escaneado (imagem), "
                "ele precisa passar por OCR antes."
            )
        titulo = titulo or p.stem.replace("_", " ").replace("-", " ").strip()
        palavras = sum(len(t.split()) for _, t in trechos)
        cur = self.db.execute(
            "INSERT INTO documentos (titulo, arquivo, paginas, trechos, palavras, criado) VALUES (?, ?, ?, ?, ?, ?)",
            (titulo, p.name, sum(1 for pg, _ in paginas if pg), len(trechos), palavras, time.time()),
        )
        doc_id = cur.lastrowid
        self.db.executemany(
            "INSERT INTO trechos (texto, documento_id, pagina) VALUES (?, ?, ?)",
            [(texto, doc_id, pagina) for pagina, texto in trechos],
        )
        self.db.commit()
        return {"id": doc_id, "titulo": titulo, "trechos": len(trechos), "palavras": palavras}

    def remover(self, doc_id: int) -> bool:
        self.db.execute("DELETE FROM trechos WHERE documento_id = ?", (doc_id,))
        cur = self.db.execute("DELETE FROM documentos WHERE id = ?", (doc_id,))
        self.db.commit()
        return cur.rowcount > 0

    def listar(self) -> list[dict]:
        return [dict(r) for r in self.db.execute("SELECT * FROM documentos ORDER BY id DESC")]

    def buscar(self, pergunta: str, k: int = 3) -> list[Trecho]:
        termos = sorted(set(normalizar(pergunta)))
        if not termos:
            return []
        # busca pela raiz: "cancel"* acha cancelar, cancelamento, cancelado…
        consulta = " OR ".join(f'"{t[:TAMANHO_RAIZ]}"*' if len(t) > TAMANHO_RAIZ else f'"{t}"' for t in termos)
        rows = self.db.execute(
            "SELECT t.texto, t.pagina, d.titulo FROM ("
            "  SELECT texto, pagina, documento_id, bm25(trechos) AS nota FROM trechos"
            "  WHERE trechos MATCH ? ORDER BY nota LIMIT ?"
            ") t JOIN documentos d ON d.id = t.documento_id ORDER BY t.nota",
            (consulta, k),
        ).fetchall()
        return [Trecho(r["titulo"], r["pagina"], r["texto"]) for r in rows]

    def frases_relevantes(self, pergunta: str, k_trechos: int = 3, n_frases: int = 2) -> list[Trecho]:
        """As frases que mais respondem à pergunta, com a fonte de cada uma.

        Entregar frases (e não trechos inteiros) cabe num contexto pequeno e ajuda
        o modelo a focar no que importa.
        """
        termos = set(raizes(pergunta))
        if not termos:
            return []
        candidatas = []
        for ordem, t in enumerate(self.buscar(pergunta, k_trechos)):
            for frase in separar_frases(t.texto):
                palavras = set(raizes(frase))
                cobertura = len(termos & palavras) / len(termos)
                if cobertura > 0:
                    # desempate: frases de trechos mais bem ranqueados e mais curtas
                    candidatas.append((cobertura, -ordem, -len(frase), Trecho(t.documento, t.pagina, frase)))
        candidatas.sort(key=lambda c: c[:3], reverse=True)
        vistas, saida = set(), []
        for *_, trecho in candidatas:
            if trecho.texto not in vistas:
                vistas.add(trecho.texto)
                saida.append(trecho)
            if len(saida) == n_frases:
                break
        return saida

    def estatisticas(self) -> dict:
        r = self.db.execute("SELECT COUNT(*), COALESCE(SUM(trechos), 0), COALESCE(SUM(palavras), 0) FROM documentos").fetchone()
        return {"documentos": r[0], "trechos": r[1], "palavras": r[2]}
