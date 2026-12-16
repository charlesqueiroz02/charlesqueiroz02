"""Ferramentas: habilidades exatas que um modelo de linguagem não deve "adivinhar".

Cada ferramenta recebe a mensagem e devolve uma resposta (str) ou None se não se aplica.
Para criar uma nova, escreva uma função e registre-a em FERRAMENTAS.
"""
from __future__ import annotations

import ast
import operator
import re
from datetime import datetime
from typing import Callable

_OPS = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
    ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod,
    ast.Pow: operator.pow, ast.USub: operator.neg, ast.UAdd: operator.pos,
}


def _avaliar_no(no):
    if isinstance(no, ast.Constant) and isinstance(no.value, (int, float)):
        return no.value
    if isinstance(no, ast.BinOp) and type(no.op) in _OPS:
        a, b = _avaliar_no(no.left), _avaliar_no(no.right)
        if isinstance(no.op, ast.Pow) and abs(b) > 100:
            raise ValueError("expoente grande demais")
        return _OPS[type(no.op)](a, b)
    if isinstance(no, ast.UnaryOp) and type(no.op) in _OPS:
        return _OPS[type(no.op)](_avaliar_no(no.operand))
    raise ValueError("expressão não permitida")


def calcular(expr: str) -> float:
    """Avalia aritmética com segurança (sem eval)."""
    expr = expr.replace("x", "*").replace("×", "*").replace("÷", "/").replace("^", "**")
    expr = re.sub(r"(\d),(\d)", r"\1.\2", expr)  # vírgula decimal brasileira
    return _avaliar_no(ast.parse(expr, mode="eval").body)


def _fmt(n: float) -> str:
    if isinstance(n, float) and n.is_integer():
        n = int(n)
    if isinstance(n, int):
        return f"{n:,}".replace(",", ".")
    return f"{n:,.6f}".rstrip("0").rstrip(".").replace(",", "X").replace(".", ",").replace("X", ".")


def ferramenta_calculadora(msg: str) -> str | None:
    # "15% de 200"
    pct = re.search(r"(\d+(?:[.,]\d+)?)\s*%\s*(?:de|do|da|sobre)\s*(\d+(?:[.,]\d+)?)", msg)
    if pct:
        p, base = (float(x.replace(",", ".")) for x in pct.groups())
        return f"{pct.group(1)}% de {pct.group(2)} = {_fmt(p * base / 100)}"

    pedido = re.search(r"quanto (é|e|da|dá)|calcul|resultado|=", msg.lower())
    for m in re.finditer(r"[-+(]*\d[\d\s.,+\-*/x×÷^()]*\d\)*", msg):
        expr = m.group(0).strip()
        if not re.search(r"\d\s*[-+*/x×÷^]\s*[-(]*\d", expr):
            continue
        if not pedido and len(expr) < 0.6 * len(msg.strip().rstrip("?")):
            continue  # números soltos numa frase (datas, telefones) não são contas
        try:
            return f"{expr} = {_fmt(calcular(expr))}"
        except (ValueError, SyntaxError, ZeroDivisionError, OverflowError):
            continue
    return None


DIAS = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"]
MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto",
         "setembro", "outubro", "novembro", "dezembro"]


def ferramenta_data_hora(msg: str) -> str | None:
    t = msg.lower()
    agora = datetime.now()
    if re.search(r"\b(que horas|horário agora|hora agora)\b", t):
        return f"Agora são {agora:%H:%M}."
    if re.search(r"\b(que dia é hoje|data de hoje|hoje é que dia|que data é hoje)\b", t):
        return f"Hoje é {DIAS[agora.weekday()]}, {agora.day} de {MESES[agora.month - 1]} de {agora.year}."
    return None


FERRAMENTAS: list[tuple[str, Callable[[str], str | None]]] = [
    ("data_hora", ferramenta_data_hora),
    ("calculadora", ferramenta_calculadora),
]


def usar_ferramentas(msg: str) -> tuple[str, str] | None:
    for nome, f in FERRAMENTAS:
        r = f(msg)
        if r is not None:
            return nome, r
    return None


# Frases que pedem para a Charloles memorizar algo.
_PADRAO_ENSINO = re.compile(
    r"^\s*(?:charloles[,:]?\s*)?(?:lembre(?:-se)?(?: de)? que|aprenda que|memorize(?: que)?|"
    r"guarde(?: isso)?:?|saiba que)\s+(.+)$",
    re.IGNORECASE | re.DOTALL,
)


def extrair_ensino(msg: str) -> str | None:
    m = _PADRAO_ENSINO.match(msg)
    if not m:
        return None
    fato = m.group(1).strip()
    return fato[0].upper() + fato[1:] if fato else None
