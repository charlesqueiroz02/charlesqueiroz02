"""Preparação de dados: textos livres (pré-treino) e conversas (ajuste de chat)."""
from __future__ import annotations

import json
import random
from pathlib import Path

import numpy as np
import torch

from .tokenizador import Tokenizador

PROMPT_SISTEMA = (
    "Você é a Charloles IA, uma inteligência artificial brasileira, prestativa e honesta. "
    "Responda em português, de forma clara. Se não souber, diga que não sabe."
)


# --------------------------------------------------------------------- leitura
def ler_textos(caminho: str | Path, log=None) -> list[str]:
    """Lê .txt, .md, .pdf e .docx de um arquivo ou de uma pasta (recursivo)."""
    from .biblioteca import FORMATOS, extrair_texto

    caminho = Path(caminho)
    arquivos = [caminho] if caminho.is_file() else sorted(caminho.rglob("*"))
    textos = []
    for p in arquivos:
        if p.is_file() and p.suffix.lower() in FORMATOS:
            texto = extrair_texto(p)
            if texto.strip():
                textos.append(texto)
                if log:
                    n = f"{len(texto.split()):,}".replace(",", ".")
                    log(f"  {p.name}: {n} palavras")
            elif log:
                log(f"  {p.name}: sem texto (PDF escaneado? precisa de OCR)")
    return textos


def ler_conversas(caminho: str | Path) -> list[list[dict]]:
    """JSONL: cada linha {"mensagens": [{"papel": "usuario"|"charloles"|"sistema", "texto": "..."}]}"""
    conversas = []
    p = Path(caminho)
    if not p.exists():
        return conversas
    for linha in p.read_text(encoding="utf-8").splitlines():
        linha = linha.strip()
        if linha:
            conversas.append(json.loads(linha)["mensagens"])
    return conversas


# ------------------------------------------------------------------- formatação
def formatar_conversa(
    tok: Tokenizador,
    mensagens: list[dict],
    sistema: str | None = PROMPT_SISTEMA,
    memorias: list[str] | None = None,
    para_gerar: bool = False,
) -> tuple[list[int], list[int]]:
    """Transforma uma conversa em ids e alvos.

    Os alvos são -100 (ignorados) em tudo que não é fala da Charloles: o modelo aprende
    a responder, não a imitar o usuário.
    """
    ids: list[int] = [tok.id("<|inicio|>")]
    alvos: list[int] = [-100]
    fim_turno = tok.id("<|fim_turno|>")

    def adiciona(trecho: list[int], treinar: bool) -> None:
        ids.extend(trecho)
        alvos.extend(trecho if treinar else [-100] * len(trecho))

    if sistema:
        adiciona([tok.id("<|sistema|>")] + tok.codificar(sistema, False) + [fim_turno], False)
    for m in memorias or []:
        adiciona([tok.id("<|memoria|>")] + tok.codificar(m, False) + [fim_turno], False)
    for m in mensagens:
        papel = m["papel"]
        if papel == "sistema":
            adiciona([tok.id("<|sistema|>")] + tok.codificar(m["texto"], False) + [fim_turno], False)
        elif papel == "usuario":
            adiciona([tok.id("<|usuario|>")] + tok.codificar(m["texto"], False) + [fim_turno], False)
        else:
            adiciona([tok.id("<|charloles|>")], False)
            adiciona(tok.codificar(m["texto"], False) + [fim_turno], True)
    if para_gerar:
        adiciona([tok.id("<|charloles|>")], False)
        return ids, []
    # desloca: o alvo da posição i é o token i+1
    return ids[:-1], alvos[1:]


# ------------------------------------------------------------------- conjuntos
def tokenizar_corpus(tok: Tokenizador, textos: list[str], destino: str | Path) -> int:
    """Salva o corpus tokenizado num arquivo binário (memmap) para treino rápido."""
    fim = tok.id("<|fim|>")
    todos: list[int] = []
    for t in textos:
        todos.extend(tok.codificar(t, permitir_especiais=False))
        todos.append(fim)
    dtype = np.uint16 if tok.tamanho < 65535 else np.uint32
    arr = np.array(todos, dtype=dtype)
    arr.tofile(destino)
    Path(str(destino) + ".dtype").write_text(arr.dtype.name)
    return len(arr)


class CorpusTokens:
    """Amostra janelas aleatórias de um corpus tokenizado (pré-treino / replay)."""

    def __init__(self, caminho: str | Path, contexto: int, fracao_validacao: float = 0.05) -> None:
        dtype = Path(str(caminho) + ".dtype").read_text().strip()
        self.dados = np.memmap(caminho, dtype=dtype, mode="r")
        self.contexto = contexto
        corte = int(len(self.dados) * (1 - fracao_validacao))
        if len(self.dados) - corte <= contexto + 1:
            corte = max(contexto + 2, len(self.dados) - (contexto + 2))
        self.partes = {"treino": (0, corte), "validacao": (corte, len(self.dados))}

    def lote(self, tamanho: int, parte: str = "treino", dispositivo: str = "cpu"):
        ini, fim = self.partes[parte]
        T = min(self.contexto, fim - ini - 1)
        if T < 2:
            raise ValueError("Corpus pequeno demais para o contexto escolhido.")
        pos = np.random.randint(ini, fim - T - 1, size=tamanho)
        x = torch.stack([torch.from_numpy(self.dados[i:i + T].astype(np.int64)) for i in pos])
        y = torch.stack([torch.from_numpy(self.dados[i + 1:i + 1 + T].astype(np.int64)) for i in pos])
        return x.to(dispositivo), y.to(dispositivo)


class ConjuntoConversas:
    """Lotes de conversas com preenchimento e perda só nas falas da Charloles."""

    def __init__(self, tok: Tokenizador, conversas: list, contexto: int) -> None:
        """`conversas`: lista de conversas, ou de pares (conversa, memorias)."""
        self.exemplos = []
        for c in conversas:
            memorias = None
            if isinstance(c, tuple):
                c, memorias = c
            ids, alvos = formatar_conversa(tok, c, memorias=memorias)
            ids, alvos = ids[-contexto:], alvos[-contexto:]
            if any(a != -100 for a in alvos):
                self.exemplos.append((ids, alvos))
        self.pad = tok.id("<|pad|>")

    def __len__(self) -> int:
        return len(self.exemplos)

    def lote(self, tamanho: int, dispositivo: str = "cpu"):
        escolha = random.choices(self.exemplos, k=tamanho)
        T = max(len(i) for i, _ in escolha)
        x = torch.full((tamanho, T), self.pad, dtype=torch.long)
        y = torch.full((tamanho, T), -100, dtype=torch.long)
        for j, (ids, alvos) in enumerate(escolha):
            x[j, :len(ids)] = torch.tensor(ids)
            y[j, :len(alvos)] = torch.tensor(alvos)
        return x.to(dispositivo), y.to(dispositivo)


# ----------------------------------------------------- exemplos com memória
_NOMES = ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio", "Gabi", "Hugo", "Iara", "João",
          "Karen", "Lucas", "Marina", "Nando", "Olívia", "Paulo", "Rita", "Sérgio", "Tânia", "Vitor"]
_CIDADES = ["Fortaleza", "Recife", "Salvador", "Manaus", "Belém", "Curitiba", "Porto Alegre",
            "Goiânia", "Natal", "Vitória", "Cuiabá", "Florianópolis", "Teresina", "Maceió"]
_COISAS = ["café", "pizza", "futebol", "xadrez", "música", "leitura", "cinema", "praia", "violão"]
_EMPRESAS = ["Valorize", "Dicta", "Aurora", "Horizonte", "Pioneira", "Ponte", "Raiz", "Vértice"]
_MOLDES = [
    ("{n} mora em {c}.", ["Onde {n} mora?", "Em que cidade {n} mora?"], "{n} mora em {c}."),
    ("{n} gosta de {g}.", ["Do que {n} gosta?", "O que {n} gosta?"], "{n} gosta de {g}."),
    ("A empresa de {n} se chama {e}.", ["Como se chama a empresa de {n}?", "Qual é a empresa de {n}?"],
     "A empresa de {n} se chama {e}."),
    ("O aniversário de {n} é em {d} de {m}.", ["Quando é o aniversário de {n}?"],
     "O aniversário de {n} é em {d} de {m}."),
]
_MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto",
          "setembro", "outubro", "novembro", "dezembro"]


_SILABAS = ["ba", "be", "ca", "co", "da", "di", "fe", "ga", "lo", "lu", "ma", "mi", "na", "ne",
            "pa", "po", "ra", "ri", "sa", "so", "ta", "te", "va", "vi", "xa", "ze", "char", "les",
            "tor", "mar", "lin", "ana", "el", "ro", "que", "gui"]


def _nome_aleatorio(rng: random.Random, capital: bool = True) -> str:
    """Nomes inventados obrigam o modelo a COPIAR da memória em vez de decorar."""
    nome = "".join(rng.choice(_SILABAS) for _ in range(rng.randint(2, 3)))
    return nome.capitalize() if capital else nome


def _fato(rng: random.Random) -> tuple[str, str, str]:
    molde, perguntas, resposta = rng.choice(_MOLDES)
    inventa = rng.random() < 0.7
    pessoa = _nome_aleatorio(rng) if inventa else rng.choice(_NOMES)
    artigo = rng.choice(["", "o ", "a "]) if inventa else ""
    v = dict(
        n=artigo + pessoa,
        c=_nome_aleatorio(rng) if rng.random() < 0.5 else rng.choice(_CIDADES),
        g=_nome_aleatorio(rng, False) if rng.random() < 0.5 else rng.choice(_COISAS),
        e=_nome_aleatorio(rng) if rng.random() < 0.5 else rng.choice(_EMPRESAS),
        d=rng.randint(1, 28), m=rng.choice(_MESES),
    )
    return tuple(_ajustar(t.format(**v)) for t in (molde, rng.choice(perguntas), resposta))


def _ajustar(texto: str) -> str:
    texto = texto.replace(" de o ", " do ").replace(" de a ", " da ")  # contrações
    return texto[0].upper() + texto[1:]


def exemplos_com_memoria(n: int = 3000, semente: int = 0) -> list[tuple[list[dict], list[str]]]:
    """Conversas sintéticas em que a resposta está numa memória (entre distrações).

    Ensinam a habilidade de *ler* a memória recuperada e responder a partir dela,
    que é o que faz o aprendizado imediato (RAG) funcionar num modelo próprio.
    """
    rng = random.Random(semente)
    saida = []
    for _ in range(n):
        fato, pergunta, resposta = _fato(rng)
        memorias = [fato] + [_fato(rng)[0] for _ in range(rng.randint(0, 2))]
        rng.shuffle(memorias)
        saida.append(([{"papel": "usuario", "texto": pergunta},
                       {"papel": "charloles", "texto": resposta}], memorias))
    return saida
