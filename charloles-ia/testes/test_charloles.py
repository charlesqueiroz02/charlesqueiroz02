"""Testes rápidos (rodam em CPU em poucos segundos): pytest testes/"""
import sys
from pathlib import Path

import pytest
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from charloles.cerebro import Charloles  # noqa: E402
from charloles.config import ConfigGeracao, ConfigModelo  # noqa: E402
from charloles.dados import formatar_conversa  # noqa: E402
from charloles.ferramentas import extrair_ensino, ferramenta_calculadora  # noqa: E402
from charloles.memoria import Memoria  # noqa: E402
from charloles.modelo import CharlolesGPT  # noqa: E402
from charloles.tokenizador import Tokenizador  # noqa: E402

TEXTOS = [
    "A Charloles IA é uma inteligência artificial brasileira. Ela aprende com as conversas. " * 20,
    "O Brasil é o maior país da América do Sul. A capital é Brasília. Ação, coração, ônibus! 🚀 " * 20,
]
CONVERSAS = [
    [{"papel": "usuario", "texto": "Quem é você?"},
     {"papel": "charloles", "texto": "Eu sou a Charloles IA."}],
    [{"papel": "usuario", "texto": "Qual é a capital do Brasil?"},
     {"papel": "charloles", "texto": "A capital do Brasil é Brasília."}],
]


@pytest.fixture(scope="module")
def tok():
    t = Tokenizador()
    t.treinar(TEXTOS, 400, verbose=False)
    return t


def test_tokenizador_ida_e_volta(tok, tmp_path):
    for texto in ["Olá, coração! Ação 123 🚀", "texto nunca visto: xyz@#", "<|usuario|>oi<|fim_turno|>"]:
        assert tok.decodificar(tok.codificar(texto), pular_especiais=False) == texto
    tok.salvar(tmp_path / "t.json")
    t2 = Tokenizador.carregar(tmp_path / "t.json")
    assert t2.codificar("Brasília é a capital") == tok.codificar("Brasília é a capital")
    assert len(tok.codificar("inteligência artificial")) < len("inteligência artificial".encode())


def test_alvos_so_na_fala_da_charloles(tok):
    ids, alvos = formatar_conversa(tok, CONVERSAS[0])
    assert len(ids) == len(alvos)
    treinados = [a for a in alvos if a != -100]
    texto = tok.decodificar(treinados)
    assert "Eu sou a Charloles IA." in texto and "Quem é você" not in texto


def test_modelo_kv_cache_igual_sem_cache():
    torch.manual_seed(0)
    cfg = ConfigModelo(tamanho_vocab=300, contexto=64, dim=64, camadas=2, cabecas=4, cabecas_kv=2)
    m = CharlolesGPT(cfg).eval()
    ids = torch.randint(0, 300, (1, 20))
    completo, _ = m(ids, alvos=ids)  # logits de todas as posições
    caches = [dict() for _ in m.blocos]
    m(ids[:, :10], caches=caches, inicio=0)
    passo = None
    for i in range(10, 20):
        passo, _ = m(ids[:, i:i + 1], caches=caches, inicio=i)
    assert torch.allclose(completo[0, -1], passo[0, -1], atol=1e-4)


def test_modelo_aprende(tok):
    torch.manual_seed(0)
    cfg = ConfigModelo(tamanho_vocab=tok.tamanho, contexto=32, dim=64, camadas=2, cabecas=4, cabecas_kv=2)
    m = CharlolesGPT(cfg)
    ids = torch.tensor([tok.codificar(TEXTOS[0])[:33]])
    opt = m.otimizador(3e-3, 0.0)
    perdas = []
    for _ in range(60):
        _, perda = m(ids[:, :-1], ids[:, 1:])
        opt.zero_grad()
        perda.backward()
        opt.step()
        perdas.append(perda.item())
    assert perdas[-1] < perdas[0] * 0.3
    gerado = list(m.gerar(ids[0, :5].tolist(), ConfigGeracao(max_tokens=10, temperatura=0)))
    assert len(gerado) == 10


def test_memoria_bm25(tmp_path):
    mem = Memoria(tmp_path / "m.db")
    mem.lembrar("A empresa do Charles se chama Valorize.")
    mem.lembrar("O cachorro da Ana se chama Bob.")
    assert mem.buscar("Como se chama a empresa do Charles?", k=1) == ["A empresa do Charles se chama Valorize."]
    assert mem.buscar("receita de bolo") == []
    i = mem.registrar("oi", "olá")
    mem.avaliar(i, 1, "Olá! Tudo bem?")
    conversas, ids_i, ids_m = mem.exemplos_para_aprender()
    assert ids_i == [i] and len(ids_m) == 2
    assert len(conversas) == 1 + 2 * 4  # 1 interação + 4 variações por fato
    assert conversas[0][1]["texto"] == "Olá! Tudo bem?"


def test_ferramentas():
    assert ferramenta_calculadora("quanto é 2 + 3 * 4?") == "2 + 3 * 4 = 14"
    assert ferramenta_calculadora("1,5 x 2") == "1,5 x 2 = 3"
    assert ferramenta_calculadora("quanto é 15% de 200?") == "15% de 200 = 30"
    assert ferramenta_calculadora("quanto é 15 de 200? 0,15 * 200") == "0,15 * 200 = 30"
    assert ferramenta_calculadora("calcule (1250 - 250) / 4") == "(1250 - 250) / 4 = 250"
    assert ferramenta_calculadora("nasci em 16/12/1990 e moro aqui faz tempo") is None
    assert ferramenta_calculadora("__import__('os')") is None
    assert extrair_ensino("Lembre que meu nome é Charles") == "Meu nome é Charles"
    assert extrair_ensino("Qual é meu nome?") is None


def test_ciclo_completo(tmp_path):
    """Cria → conversa → ensina → avalia → dorme → reverte."""
    ia = Charloles.criar(tmp_path / "c", TEXTOS, CONVERSAS, preset="mini", tamanho_vocab=400,
                         passos_pretreino=20, passos_chat=10, lote=4, dispositivo="cpu",
                         log=lambda *_: None)
    r = ia.responder("Quem é você?")
    assert r["fim"] and r["id"] > 0
    assert ia.responder("quanto é 7 * 6?")["resposta"] == "7 * 6 = 42"
    assert "Vou lembrar" in ia.responder("lembre que o gato se chama Mimi")["resposta"]
    assert ia.responder("como se chama o gato?")["memorias"] == ["O gato se chama Mimi"]
    ia.avaliar(r["id"], 1, "Eu sou a Charloles IA.")
    resultado = ia.dormir(passos=10, log=lambda *_: None)
    assert resultado["status"] in {"aceita", "rejeitada"}
    assert ia.estado()["memorias"] == 1
    ia.reverter("v0000")
    assert ia.versao == 0
