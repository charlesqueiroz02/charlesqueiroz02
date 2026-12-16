"""Tokenizador BPE em nível de bytes, escrito do zero.

- Funciona com qualquer texto (acentos, emojis, código): a base são os 256 bytes.
- Pré-separa o texto em palavras/pontuação/espaços (como o GPT-2) e aprende fusões
  dos pares de bytes mais frequentes até atingir o tamanho de vocabulário pedido.
- Tokens especiais marcam os papéis da conversa.
"""
from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path
from typing import Iterable

ESPECIAIS = [
    "<|pad|>",
    "<|inicio|>",
    "<|fim|>",
    "<|sistema|>",
    "<|usuario|>",
    "<|charloles|>",
    "<|memoria|>",
    "<|fim_turno|>",
]

# \w em Python já cobre letras acentuadas (á, ç, ñ...).
PADRAO = re.compile(r" ?\w+| ?[^\s\w]+|\s+(?!\S)|\s+", re.UNICODE)


def _contar_pares(seqs: dict[tuple[int, ...], int]) -> Counter:
    pares: Counter = Counter()
    for seq, freq in seqs.items():
        for a, b in zip(seq, seq[1:]):
            pares[(a, b)] += freq
    return pares


def _fundir(seq: tuple[int, ...], par: tuple[int, int], novo: int) -> tuple[int, ...]:
    saida = []
    i = 0
    n = len(seq)
    while i < n:
        if i < n - 1 and seq[i] == par[0] and seq[i + 1] == par[1]:
            saida.append(novo)
            i += 2
        else:
            saida.append(seq[i])
            i += 1
    return tuple(saida)


class Tokenizador:
    def __init__(self) -> None:
        self.fusoes: dict[tuple[int, int], int] = {}
        self.vocab: dict[int, bytes] = {i: bytes([i]) for i in range(256)}
        self.especiais: dict[str, int] = {}
        self._cache: dict[str, list[int]] = {}
        self._re_especiais: re.Pattern | None = None

    # ------------------------------------------------------------------ treino
    def treinar(self, textos: Iterable[str], tamanho_vocab: int, verbose: bool = True) -> None:
        n_fusoes = tamanho_vocab - 256 - len(ESPECIAIS)
        if n_fusoes < 0:
            raise ValueError("tamanho_vocab muito pequeno")

        palavras: Counter = Counter()
        for texto in textos:
            palavras.update(PADRAO.findall(texto))
        seqs: dict[tuple[int, ...], int] = {
            tuple(p.encode("utf-8")): f for p, f in palavras.items()
        }

        self.fusoes = {}
        self.vocab = {i: bytes([i]) for i in range(256)}
        for i in range(n_fusoes):
            pares = _contar_pares(seqs)
            if not pares:
                break
            par, freq = pares.most_common(1)[0]
            if freq < 2:
                break
            novo = 256 + i
            self.fusoes[par] = novo
            self.vocab[novo] = self.vocab[par[0]] + self.vocab[par[1]]
            # só reescreve as sequências que contêm o par
            seqs_novas = {}
            for seq, f in seqs.items():
                if par[0] in seq:
                    seq = _fundir(seq, par, novo)
                seqs_novas[seq] = seqs_novas.get(seq, 0) + f
            seqs = seqs_novas
            if verbose and (i + 1) % 500 == 0:
                print(f"  fusão {i + 1}/{n_fusoes}: {self.vocab[novo]!r} (freq {freq})")

        base = 256 + len(self.fusoes)
        self.especiais = {tok: base + j for j, tok in enumerate(ESPECIAIS)}
        self._preparar()

    def _preparar(self) -> None:
        self._cache = {}
        self._rank = {par: idx for par, idx in self.fusoes.items()}
        self._inv_especiais = {v: k for k, v in self.especiais.items()}
        self._re_especiais = re.compile(
            "(" + "|".join(re.escape(t) for t in self.especiais) + ")"
        ) if self.especiais else None

    # ------------------------------------------------------------- codificação
    @property
    def tamanho(self) -> int:
        return 256 + len(self.fusoes) + len(self.especiais)

    def id(self, especial: str) -> int:
        return self.especiais[especial]

    def _codificar_pedaco(self, pedaco: str) -> list[int]:
        if pedaco in self._cache:
            return self._cache[pedaco]
        ids = list(pedaco.encode("utf-8"))
        while len(ids) >= 2:
            # aplica a fusão aprendida mais cedo (menor id) primeiro
            melhor = min(zip(ids, ids[1:]), key=lambda p: self._rank.get(p, float("inf")))
            if melhor not in self._rank:
                break
            ids = list(_fundir(tuple(ids), melhor, self._rank[melhor]))
        if len(self._cache) < 200_000:
            self._cache[pedaco] = ids
        return ids

    def codificar(self, texto: str, permitir_especiais: bool = True) -> list[int]:
        ids: list[int] = []
        partes = (
            self._re_especiais.split(texto)
            if permitir_especiais and self._re_especiais
            else [texto]
        )
        for parte in partes:
            if not parte:
                continue
            if permitir_especiais and parte in self.especiais:
                ids.append(self.especiais[parte])
                continue
            for pedaco in PADRAO.findall(parte):
                ids.extend(self._codificar_pedaco(pedaco))
        return ids

    def decodificar(self, ids: Iterable[int], pular_especiais: bool = True) -> str:
        buf = bytearray()
        for i in ids:
            if i in self._inv_especiais:
                if not pular_especiais:
                    buf.extend(self._inv_especiais[i].encode("utf-8"))
            elif i in self.vocab:
                buf.extend(self.vocab[i])
        return buf.decode("utf-8", errors="replace")

    # ------------------------------------------------------------- persistência
    def salvar(self, caminho: str | Path) -> None:
        dados = {
            "versao": 1,
            "fusoes": [[a, b, novo] for (a, b), novo in self.fusoes.items()],
            "especiais": self.especiais,
        }
        Path(caminho).write_text(json.dumps(dados), encoding="utf-8")

    @classmethod
    def carregar(cls, caminho: str | Path) -> "Tokenizador":
        dados = json.loads(Path(caminho).read_text(encoding="utf-8"))
        tok = cls()
        for a, b, novo in dados["fusoes"]:
            tok.fusoes[(a, b)] = novo
            tok.vocab[novo] = tok.vocab[a] + tok.vocab[b]
        tok.especiais = dados["especiais"]
        tok._preparar()
        return tok
