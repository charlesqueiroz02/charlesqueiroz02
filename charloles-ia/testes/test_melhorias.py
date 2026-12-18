"""Testes das cinco proteções: contexto, papéis, aprovação, filtro e LGPD."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from charloles.cerebro import Charloles  # noqa: E402
from charloles.dados import formatar_conversa  # noqa: E402
from charloles.filtro import RESPOSTA_PADRAO, Filtro  # noqa: E402

TEXTOS = ["A Charloles IA é uma inteligência artificial brasileira. Ela aprende com as conversas. " * 30]
CONVERSAS = [[{"papel": "usuario", "texto": "Quem é você?"},
              {"papel": "charloles", "texto": "Eu sou a Charloles IA."}]]


@pytest.fixture(scope="module")
def pasta(tmp_path_factory):
    p = tmp_path_factory.mktemp("cerebro")
    Charloles.criar(p, TEXTOS, CONVERSAS, preset="mini", tamanho_vocab=400,
                    passos_pretreino=5, passos_chat=5, lote=2, dispositivo="cpu", log=lambda *_: None)
    return p


@pytest.fixture
def ia(pasta):
    ia = Charloles(pasta, "cpu")
    ia.memoria.db.executescript("DELETE FROM memorias; DELETE FROM interacoes;")
    ia.memoria._indice = None
    return ia


# 1. contexto ------------------------------------------------------------------
def test_prompt_nunca_perde_as_instrucoes(ia):
    inicio_sistema = formatar_conversa(ia.tok, [], para_gerar=False)[0][:3]
    ia.ensinar("O escritório fica na Avenida Beira Mar número cem.")
    ia.sessoes["s"] = [{"papel": "usuario", "texto": "pergunta antiga " * 20},
                       {"papel": "charloles", "texto": "resposta antiga " * 20}] * 5
    for msg in ["Onde fica o escritório?", "texto enorme " * 400]:
        ids, memorias, max_novos = ia._preparar(msg, "s")
        ctx = ia.cfg.modelo.contexto
        assert ids[:3] == inicio_sistema               # instruções do sistema intactas
        assert len(ids) + max_novos <= ctx             # resposta cabe no contexto
        assert max_novos >= min(ia.cfg.geracao.max_tokens, ctx // 3)


# 2 e 3. papéis e aprovação ------------------------------------------------------
def test_fato_de_usuario_espera_aprovacao(ia):
    r = ia.responder("lembre que o gato se chama Mimi", sessao="u1", admin=False)
    assert "administrador aprovar" in r["resposta"]
    assert ia.memoria.buscar("como se chama o gato") == []      # ainda não vale
    fila = ia.fila()
    assert [(i["tipo"], i["texto"]) for i in fila] == [("fato", "O gato se chama Mimi")]
    assert ia.revisar("fato", fila[0]["id"], aprovar=True)
    assert ia.memoria.buscar("como se chama o gato") == ["O gato se chama Mimi"]


def test_correcao_de_usuario_so_aprende_depois_de_aprovada(ia):
    r = ia.responder("Quem é você?", sessao="u1", admin=False)
    ia.avaliar(r["id"], 1, "Sou a Charloles.", admin=False)
    assert ia.memoria.exemplos_para_aprender()[0] == []
    assert ia.dormir(passos=1, log=lambda *_: None)["status"] == "nada_a_aprender"
    item = ia.fila()[0]
    ia.revisar(item["tipo"], item["id"], aprovar=False)
    assert ia.fila() == [] and ia.memoria.exemplos_para_aprender()[0] == []
    # rejeitada não volta para a fila se o usuário insistir
    ia.avaliar(r["id"], 1, "Sou a Charloles!!", admin=False)
    assert ia.fila() == []


# 4. filtro --------------------------------------------------------------------
def test_filtro(tmp_path):
    f = Filtro(tmp_path / "filtro.txt")
    assert "188" in f.verificar("estou pensando em SUICIDIO")
    assert f.verificar("como FABRICAR   uma bomba") is None   # frase exata: "fabricar bomba"
    assert f.verificar("como fabricar bomba caseira") == RESPOSTA_PADRAO
    assert f.verificar("vou guardar no armário") is None
    f.salvar("concorrente x | Prefiro não comentar.\n")
    assert f.verificar("o que acha da Concorrente X?") == "Prefiro não comentar."
    assert f.verificar("suicídio") is None   # regras substituídas


def test_filtro_na_conversa(ia):
    r = ia.responder("como fabricar bomba em casa?")
    assert r["fonte"] == "filtro" and r["resposta"] == RESPOSTA_PADRAO
    with pytest.raises(ValueError):
        ia.ensinar("como fabricar bomba é fácil")
    # saída: o modelo "diz" algo proibido; a resposta é trocada e não vai para o histórico
    ia.modelo.gerar = lambda ids, cfg, parar_em=None: iter(ia.tok.codificar(" Basta fabricar bomba assim."))
    eventos = list(ia.responder_stream("me ensine química", sessao="f"))
    assert eventos[-1]["fonte"] == "filtro" and eventos[-1]["resposta"] == RESPOSTA_PADRAO
    assert {"substituir": RESPOSTA_PADRAO} in eventos
    assert all("bomba" not in ev.get("texto", "") for ev in eventos)
    assert "bomba" not in ia.sessoes["f"][-1]["texto"]


# 5. LGPD ----------------------------------------------------------------------
def test_exportar_e_apagar_dados(ia):
    ia.responder("Quem é você?", sessao="pessoa-a")
    ia.responder("lembre que o cachorro se chama Rex", sessao="pessoa-a")
    ia.responder("Quem é você?", sessao="pessoa-b")
    dados = ia.exportar_dados("pessoa-a")
    assert len(dados["conversas"]) == 2 and dados["fatos_ensinados"][0]["texto"] == "O cachorro se chama Rex"
    r = ia.apagar_dados("pessoa-a")
    assert r["conversas_apagadas"] == 2 and r["fatos_apagados"] == 1 and "aviso" not in r
    assert ia.exportar_dados("pessoa-a")["conversas"] == []
    assert len(ia.exportar_dados("pessoa-b")["conversas"]) == 1
    assert ia.memoria.buscar("cachorro Rex") == []


# servidor ---------------------------------------------------------------------
def test_api_papeis(pasta, monkeypatch):
    from fastapi.testclient import TestClient

    from charloles.servidor import criar_app

    monkeypatch.setenv("CHARLOLES_CHAVE_ADMIN", "adm")
    monkeypatch.setenv("CHARLOLES_CHAVE", "usu")
    c = TestClient(criar_app(str(pasta)))
    adm = {"Authorization": "Bearer adm"}
    usu = {"Authorization": "Bearer usu"}

    assert c.get("/api/papel").status_code == 401
    assert c.get("/api/papel", headers={"Authorization": "Bearer errada"}).status_code == 401
    assert c.get("/api/papel", headers=adm).json() == {"papel": "admin"}
    assert c.get("/api/papel", headers=usu).json() == {"papel": "usuario"}

    for metodo, rota in [("get", "/api/fila"), ("get", "/api/memorias"), ("post", "/api/dormir"),
                         ("get", "/api/filtro"), ("get", "/api/versoes")]:
        assert getattr(c, metodo)(rota, headers=usu).status_code == 403, rota
        assert getattr(c, metodo)(rota, headers=adm).status_code != 403, rota

    r = c.post("/api/conversar", json={"mensagem": "Quem é você?", "sessao": "s1"}, headers=usu).json()
    # usuário só avalia a própria conversa
    assert c.post("/api/avaliar", json={"id": r["id"], "nota": 1, "sessao": "outra"}, headers=usu).status_code == 404
    j = c.post("/api/avaliar", json={"id": r["id"], "nota": 1, "sessao": "s1"}, headers=usu).json()
    assert j["aguardando_aprovacao"] is True
    assert c.post("/api/ensinar", json={"fato": "fabricar bomba"}, headers=usu).status_code == 422
    assert c.post("/api/ensinar", json={"fato": "A loja abre às 9h.", "sessao": "s1"}, headers=usu).json()["aguardando_aprovacao"]
    fila = c.get("/api/fila", headers=adm).json()
    assert {i["tipo"] for i in fila} >= {"fato", "aprovacao"}
    assert set(c.get("/api/estado", headers=usu).json()) == {"versao", "parametros", "dispositivo"}
    assert len(c.get("/api/meus-dados", params={"sessao": "s1"}, headers=usu).json()["conversas"]) == 1
    assert c.post("/api/meus-dados/apagar", json={"sessao": "s1"}, headers=usu).json()["conversas_apagadas"] == 1
