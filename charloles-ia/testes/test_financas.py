"""Ferramentas financeiras exatas: Graham, Bazin e juros compostos."""
import pytest

from charloles.ferramentas import (bazin, graham, juros_compostos, numero_br, reais,
                                   usar_ferramentas)


def resp(msg):
    return usar_ferramentas(msg)


def test_numero_br():
    assert numero_br("1.000") == 1000
    assert numero_br("1.000,50") == 1000.5
    assert numero_br("2,4") == 2.4
    assert numero_br("10", "mil") == 10_000
    assert numero_br("1", "milhão") == 1_000_000
    assert reais(1234567.891) == "R$ 1.234.567,89"


def test_formulas():
    assert graham(5, 30) == pytest.approx(58.0948, abs=1e-3)
    assert graham(-1, 30) is None
    assert bazin(2.4) == pytest.approx(40)
    assert bazin(3.2, 8) == pytest.approx(40)
    assert juros_compostos(1000, 1, 60) == pytest.approx(1816.70, abs=0.01)
    assert juros_compostos(1000, 1, 60, 200) == pytest.approx(18150.63, abs=0.01)
    assert juros_compostos(0, 0, 10, 100) == pytest.approx(1000)


def test_graham_na_conversa():
    nome, r = resp("Qual o preço justo de Graham da PETR4 com LPA 5 e VPA 30?")
    assert nome == "graham" and "R$ 58,09" in r
    _, r = resp("graham lpa 4,50 vpa 22,30 cotação 28")
    assert "R$ 47,52" in r and "abaixo" in r
    _, r = resp("graham com LPA -2 e VPA 10")
    assert "não se aplica" in r
    _, r = resp("preço justo de Graham da Vale")
    assert "preciso do LPA" in r


def test_bazin_na_conversa():
    nome, r = resp("preço teto de Bazin com dividendos de R$ 2,40")
    assert nome == "bazin" and "R$ 40,00" in r and "6%" in r
    _, r = resp("bazin proventos 3,2 yield de 8% cotação R$ 45")
    assert "R$ 40,00" in r and "acima" in r
    _, r = resp("preço teto da TAEE11")
    assert "dividendos anuais" in r


def test_juros_na_conversa():
    nome, r = resp("Quanto rendem R$ 1.000 a 1% ao mês por 5 anos, aportando R$ 200 por mês?")
    assert nome == "juros_compostos"
    assert "R$ 18.150,63" in r and "R$ 13.000,00" in r and "R$ 5.150,63" in r
    _, r = resp("juros compostos de 10 mil a 12% ao ano por 3 anos")
    assert "R$ 14.049,28" in r  # taxa anual convertida para a mensal equivalente
    _, r = resp("se eu aplicar 500 reais por mês a 0,8% a.m. durante 10 anos")
    assert "sem capital inicial" in r and "R$ 60.000,00" in r
    _, r = resp("investindo 1 milhão a 0,5% ao mês por 18 meses")
    assert "R$ 1.093.928,94" in r
    _, r = resp("juros compostos a 1% ao mês")
    assert "valor investido e o prazo" in r


def test_nao_atrapalha_outras_ferramentas():
    assert resp("quanto é 15% de 200?") == ("calculadora", "15% de 200 = 30")
    assert resp("o brasil tem 27 estados") is None
    assert resp("quem foi Benjamin Graham?") is None  # conversa, não cálculo
    assert resp("o que é o método Bazin?") is None
