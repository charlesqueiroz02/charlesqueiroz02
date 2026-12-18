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


# ---------------------------------------------------------------------------
# Finanças: Graham, Bazin e juros compostos (fórmulas exatas, nunca "de cabeça")
# ---------------------------------------------------------------------------

_NUM = r"-?\d[\d.,]*\d|-?\d"
_ESCALA = r"(?:\s*(milh(?:ão|ao|ões|oes)|bilh(?:ão|ao|ões|oes)|mil)\b)?"


def numero_br(texto: str, escala: str | None = None) -> float:
    """Converte número no formato brasileiro: '1.000,50', '2,4', '1.000', '58.09', '10' + 'mil'."""
    s = texto.strip()
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"-?\d{1,3}(\.\d{3})+", s):
        s = s.replace(".", "")  # 1.000 / 1.000.000 = separador de milhar
    v = float(s)
    if escala:
        e = escala.lower()
        v *= 1e3 if e == "mil" else 1e6 if e.startswith("milh") else 1e9
    return v


def _valor(t: str, chaves: str) -> float | None:
    """Número logo depois de uma palavra-chave: 'lpa 5', 'vpa de 30', 'dividendos: R$ 2,40'."""
    m = re.search(rf"\b(?:{chaves})\b[^\d\-]{{0,25}}?(?:r\$\s*)?({_NUM}){_ESCALA}", t)
    return numero_br(m.group(1), m.group(2)) if m else None


def reais(v: float) -> str:
    s = f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"-R$ {s[1:]}" if s.startswith("-") else f"R$ {s}"


def _pct(v: float) -> str:
    return _fmt(round(v, 2)) + "%"


_COTACAO = r"cota[çc][ãa]o|pre[çc]o atual|pre[çc]o de hoje|negociad[ao] a|custa|cotad[ao] a|vale hoje"


def _comparar(justo: float, cotacao: float | None, nome: str) -> str:
    if cotacao is None or cotacao <= 0:
        return ""
    margem = (justo - cotacao) / justo * 100
    if margem >= 0:
        return (f" Com a cotação de {reais(cotacao)}, a ação está {_pct(margem)} abaixo do {nome} "
                f"(margem de segurança de {_pct(margem)}).")
    return f" Com a cotação de {reais(cotacao)}, a ação está {_pct(-margem)} acima do {nome}."


def graham(lpa: float, vpa: float) -> float | None:
    """Preço justo de Graham: √(22,5 × LPA × VPA). Não se aplica com LPA ou VPA ≤ 0."""
    if lpa <= 0 or vpa <= 0:
        return None
    return (22.5 * lpa * vpa) ** 0.5


def bazin(dividendos: float, yield_minimo: float = 6.0) -> float:
    """Preço teto de Bazin: dividendos anuais por ação ÷ yield mínimo (padrão 6%)."""
    return dividendos / (yield_minimo / 100)


def juros_compostos(capital: float, taxa_mensal: float, meses: int, aporte: float = 0.0) -> float:
    """Montante: C·(1+i)^n + A·((1+i)^n − 1)/i, com aportes no fim de cada mês. Taxa em %."""
    i = taxa_mensal / 100
    fator = (1 + i) ** meses
    serie = aporte * meses if i == 0 else aporte * (fator - 1) / i
    return capital * fator + serie


def ferramenta_graham(msg: str) -> str | None:
    t = msg.lower()
    if "graham" not in t or not re.search(r"pre[çc]o|justo|calcul|lpa|vpa|lucro|patrimon|quanto", t):
        return None  # "quem foi Graham?" é conversa, não cálculo
    lpa = _valor(t, r"lpa|lucro por a[çc][ãa]o")
    vpa = _valor(t, r"vpa|valor patrimonial(?: por a[çc][ãa]o)?")
    if lpa is None or vpa is None:
        return ("Para calcular o preço justo de Graham preciso do LPA (lucro por ação) e do VPA "
                "(valor patrimonial por ação). Exemplo: \"preço justo de Graham com LPA 5 e VPA 30\". "
                "Se quiser, informe também a cotação para eu calcular a margem de segurança.")
    justo = graham(lpa, vpa)
    if justo is None:
        return (f"A fórmula de Graham não se aplica com LPA {_fmt(lpa)} e VPA {_fmt(vpa)}: os dois precisam "
                "ser positivos. Empresa com prejuízo ou patrimônio negativo não tem preço justo de Graham.")
    return (f"Preço justo de Graham = √(22,5 × {_fmt(lpa)} × {_fmt(vpa)}) = {reais(justo)}."
            + _comparar(justo, _valor(t, _COTACAO), "preço justo"))


def ferramenta_bazin(msg: str) -> str | None:
    t = msg.lower()
    if not re.search(r"pre[çc]o[ -]teto", t) and not (
            "bazin" in t and re.search(r"pre[çc]o|teto|calcul|dividend|provent|dpa|quanto", t)):
        return None  # "quem foi Bazin?" é conversa, não cálculo
    div = _valor(t, r"dividendos?|proventos?|dpa|paga|pagou|distribui|distribuiu")
    if div is None:
        return ("Para calcular o preço teto de Bazin preciso dos dividendos anuais por ação (dos últimos "
                "12 meses ou a média dos anos). Exemplo: \"preço teto de Bazin com dividendos de R$ 2,40\". "
                "O yield mínimo padrão é 6%; você pode mudar, ex.: \"yield de 8%\".")
    if div <= 0:
        return "Sem dividendos não há preço teto de Bazin: a fórmula depende do que a empresa paga."
    y = re.search(rf"(?:yield|dy|rendimento|retorno|taxa)\D{{0,20}}?({_NUM})\s*%", t) or \
        re.search(rf"({_NUM})\s*%", t)
    yield_min = numero_br(y.group(1)) if y else 6.0
    if yield_min <= 0:
        return "O yield mínimo precisa ser maior que zero."
    teto = bazin(div, yield_min)
    return (f"Preço teto de Bazin = {reais(div)} ÷ {_pct(yield_min)} = {reais(teto)}."
            + _comparar(teto, _valor(t, _COTACAO), "preço teto"))


_PERIODO_MES = r"(?:ao m[êe]s|a\.?\s?m\.?|mensais|mensal|por m[êe]s)"
_PERIODO_ANO = r"(?:ao ano|a\.?\s?a\.?|anuais|anual|por ano)"


def ferramenta_juros(msg: str) -> str | None:
    t = msg.lower()
    taxa_m = re.search(rf"({_NUM})\s*%\s*{_PERIODO_MES}", t)
    taxa_a = re.search(rf"({_NUM})\s*%\s*{_PERIODO_ANO}", t)
    taxa_livre = re.search(rf"({_NUM})\s*%", t)
    if "juros compostos" not in t and not ((taxa_m or taxa_a) and re.search(r"rend|render|investi|aplic|aport|juros|acumul|guard|poupa", t)):
        return None

    anos = re.search(rf"({_NUM})\s*anos?\b", t)
    meses = re.search(rf"({_NUM})\s*m[êe]s(?:es)?\b(?!\s*(?:de\s+)?aport)", t)
    n = 0.0
    if anos:
        n += numero_br(anos.group(1)) * 12
    if meses:
        n += numero_br(meses.group(1))

    # taxa: mensal direta, anual convertida para mensal equivalente; sem período, assume ao mês
    if taxa_m:
        taxa, descr = numero_br(taxa_m.group(1)), None
    elif taxa_a:
        anual = numero_br(taxa_a.group(1))
        taxa = ((1 + anual / 100) ** (1 / 12) - 1) * 100
        descr = f"{_pct(anual)} ao ano = {_fmt(round(taxa, 4))}% ao mês equivalente"
    elif taxa_livre:
        taxa, descr = numero_br(taxa_livre.group(1)), "(considerei a taxa ao mês)"
    else:
        taxa = None

    # aporte mensal: "aportando 200 por mês", "aportes de R$ 500", "300 todo mês"
    aporte_m = re.search(rf"aport\w*[^\d]{{0,20}}?(?:r\$\s*)?({_NUM}){_ESCALA}", t) or \
        re.search(rf"(?:r\$\s*)?({_NUM}){_ESCALA}\s*(?:reais\s*)?(?:por m[êe]s|todo m[êe]s|mensais|mensalmente|a cada m[êe]s)", t)
    aporte = numero_br(aporte_m.group(1), aporte_m.group(2)) if aporte_m else 0.0

    # capital inicial: número em R$ (ou após "investir/aplicar/capital") que não seja o aporte
    ocupados = [m.span(1) for m in (taxa_m, taxa_a, taxa_livre, anos, meses, aporte_m) if m]
    capital = None
    for padrao in (rf"r\$\s*({_NUM}){_ESCALA}",
                   rf"(?:capital|inicial|investi\w*|aplic\w*|guard\w*|tenho|com)\s*(?:de\s*)?({_NUM}){_ESCALA}",
                   rf"({_NUM}){_ESCALA}\s*reais",
                   rf"({_NUM}){_ESCALA}"):
        for m in re.finditer(padrao, t):
            if not any(a <= m.start(1) < b for a, b in ocupados):
                capital = numero_br(m.group(1), m.group(2))
                break
        if capital is not None:
            break
    if capital is None and aporte:
        capital = 0.0

    faltando = [nome for nome, v in (("o valor investido", capital), ("a taxa (ex.: 1% ao mês ou 12% ao ano)", taxa),
                                      ("o prazo (ex.: 5 anos ou 18 meses)", n or None)) if v is None]
    if faltando:
        return ("Para calcular os juros compostos preciso saber "
                + (", ".join(faltando[:-1]) + " e " if len(faltando) > 1 else "") + faltando[-1] + ". Exemplo: "
                "\"quanto rendem R$ 1.000 a 1% ao mês por 5 anos, aportando R$ 200 por mês?\"")
    if n > 1200 or taxa > 100 or taxa <= -100:
        return "Esses valores fogem do razoável (prazo até 100 anos, taxa até 100% ao mês)."

    meses_int = round(n)
    montante = juros_compostos(capital, taxa, meses_int, aporte)
    investido = capital + aporte * meses_int
    prazo = f"{meses_int} meses" + (f" ({_fmt(round(meses_int / 12, 2))} anos)" if meses_int >= 12 else "")
    partes = [f"Juros compostos em {prazo} a {_fmt(round(taxa, 4))}% ao mês"]
    if descr:
        partes[0] += f" {descr}" if descr.startswith("(") else f" ({descr})"
    partes[0] += ":"
    if capital and aporte:
        partes.append(f"capital inicial {reais(capital)} + aportes de {reais(aporte)} por mês.")
    elif aporte:
        partes.append(f"aportes de {reais(aporte)} por mês, sem capital inicial.")
    else:
        partes.append(f"capital inicial {reais(capital)}.")
    partes.append(f"Montante final: {reais(montante)}. Total investido: {reais(investido)}. "
                  f"Juros ganhos: {reais(montante - investido)}.")
    formula = "M = C × (1 + i)^n" + (" + A × ((1 + i)^n − 1) ÷ i" if aporte else "")
    partes.append(f"Fórmula: {formula}.")
    return " ".join(partes)


FERRAMENTAS: list[tuple[str, Callable[[str], str | None]]] = [
    ("data_hora", ferramenta_data_hora),
    ("graham", ferramenta_graham),
    ("bazin", ferramenta_bazin),
    ("juros_compostos", ferramenta_juros),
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
