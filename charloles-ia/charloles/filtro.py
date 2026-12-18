"""Filtro de conteúdo: bloqueia temas e palavras na entrada e na saída.

As regras ficam em `cerebro/filtro.txt`, um arquivo de texto que o administrador
edita (pela tela ou à mão). Uma regra por linha:

    termo ou frase
    termo ou frase | resposta personalizada

A comparação ignora maiúsculas e acentos e só casa palavras inteiras
("arma" não bloqueia "armário").
"""
from __future__ import annotations

import re
import shutil
import unicodedata
from pathlib import Path

PADRAO = Path(__file__).parent / "filtro_padrao.txt"
RESPOSTA_PADRAO = "Desculpe, não posso ajudar com esse assunto."


def _sem_acento(texto: str) -> str:
    texto = unicodedata.normalize("NFKD", texto.lower())
    return "".join(c for c in texto if not unicodedata.combining(c))


class Filtro:
    def __init__(self, caminho: str | Path) -> None:
        self.caminho = Path(caminho)
        if not self.caminho.exists():
            shutil.copy(PADRAO, self.caminho)
        self.recarregar()

    def recarregar(self) -> None:
        self.regras: list[tuple[re.Pattern, str]] = []
        for linha in self.caminho.read_text(encoding="utf-8").splitlines():
            linha = linha.strip()
            if not linha or linha.startswith("#"):
                continue
            termo, _, resposta = linha.partition("|")
            termo = _sem_acento(termo.strip())
            if not termo:
                continue
            # espaços na regra casam qualquer espaçamento no texto
            padrao = r"\b" + r"\s+".join(re.escape(p) for p in termo.split()) + r"\b"
            self.regras.append((re.compile(padrao), resposta.strip() or RESPOSTA_PADRAO))

    def verificar(self, texto: str) -> str | None:
        """Devolve a resposta de bloqueio se o texto bater numa regra; senão None."""
        normal = _sem_acento(texto)
        for padrao, resposta in self.regras:
            if padrao.search(normal):
                return resposta
        return None

    def texto(self) -> str:
        return self.caminho.read_text(encoding="utf-8")

    def salvar(self, conteudo: str) -> int:
        tmp = self.caminho.with_suffix(".tmp")
        tmp.write_text(conteudo, encoding="utf-8")
        tmp.replace(self.caminho)
        self.recarregar()
        return len(self.regras)
