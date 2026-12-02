"""M4 — Conversão de fórmulas proposicionais para FNC pela transformação de Tseitin.

Por que existe: distribuir ∨ sobre ∧ pode explodir exponencialmente. A transformação de Tseitin dá um nome (variável
auxiliar g) a cada subfórmula e escreve só a definição "g ↔ operador(filhos)", com cláusulas de tamanho constante.
O resultado é equisatisfatível com a fórmula original e tem tamanho linear. Como cada g é definida por equivalência,
cada modelo da fórmula corresponde a exatamente um modelo da CNF (a contagem de modelos se preserva).

Fórmulas são tuplas: ("var", nome) · ("not", f) · ("and", f, ...) · ("or", f, ...) · ("imp", a, b) · ("iff", a, b).
Texto aceito por `ler_formula`:  !  &  |  ->  <->  e parênteses, com átomos como x(sala,minuto)
(precedência: ! > & > | > -> > <->; -> é associativo à direita).
"""
import re

_TOK = re.compile(r"\s*(<->|->|!|&|\||\(|\)|[A-Za-z_][A-Za-z0-9_]*\s*\([^()]*\)|[A-Za-z_][A-Za-z0-9_]*)")


def ler_formula(texto):
    toks, pos = [], 0
    texto = texto.strip()
    while pos < len(texto):
        m = _TOK.match(texto, pos)
        if not m:
            raise ValueError(f"não entendi a fórmula perto de: {texto[pos:pos + 12]!r}")
        toks.append(re.sub(r"\s+", "", m.group(1)) if m.group(1)[0].isalpha() else m.group(1))
        pos = m.end()
    i = [0]

    def ver():
        return toks[i[0]] if i[0] < len(toks) else None

    def come(t=None):
        v = ver()
        if v is None or (t is not None and v != t):
            raise ValueError(f"esperava {t!r} e achei {v!r}")
        i[0] += 1
        return v

    def eq():
        a = imp()
        while ver() == "<->":
            come(); a = ("iff", a, imp())
        return a

    def imp():
        a = ou()
        if ver() == "->":
            come(); return ("imp", a, imp())
        return a

    def ou():
        fs = [e()]
        while ver() == "|":
            come(); fs.append(e())
        return fs[0] if len(fs) == 1 else ("or", *fs)

    def e():
        fs = [nao()]
        while ver() == "&":
            come(); fs.append(nao())
        return fs[0] if len(fs) == 1 else ("and", *fs)

    def nao():
        if ver() == "!":
            come(); return ("not", nao())
        if ver() == "(":
            come(); f = eq(); come(")"); return f
        v = ver()
        if v is None or v in ("&", "|", ")", "->", "<->"):
            raise ValueError("fórmula incompleta")
        come(); return ("var", v)

    if not toks:
        raise ValueError("fórmula vazia")
    f = eq()
    if ver() is not None:
        raise ValueError(f"sobrou texto: {ver()!r}")
    return f


def mostrar(f):
    t = f[0]
    if t == "var": return f[1]
    if t == "not": return "!" + (mostrar(f[1]) if f[1][0] in ("var", "not") else "(" + mostrar(f[1]) + ")")
    if t in ("and", "or"): return "(" + (" & " if t == "and" else " | ").join(mostrar(x) for x in f[1:]) + ")"
    return "(" + mostrar(f[1]) + (" -> " if t == "imp" else " <-> ") + mostrar(f[2]) + ")"


def atomos(f, acc=None):
    acc = [] if acc is None else acc
    if f[0] == "var":
        if f[1] not in acc: acc.append(f[1])
    else:
        for x in f[1:]: atomos(x, acc)
    return acc


def tseitin(f, idx_atomo, primeira_aux):
    """Devolve (clausulas, n_aux, literal_raiz). `idx_atomo(nome)` dá o número da variável do átomo;
    as auxiliares são numeradas a partir de `primeira_aux`. O chamador adiciona [literal_raiz] para afirmar f."""
    cl, cont = [], [0]
    memo = {}

    def nova():
        cont[0] += 1
        return primeira_aux + cont[0] - 1

    def lit(g):
        if g[0] == "var": return idx_atomo(g[1])
        if g[0] == "not": return -lit(g[1])
        if g in memo: return memo[g]
        fs = [lit(x) for x in g[1:]]
        v = nova(); memo[g] = v
        if g[0] == "and":      # v <-> (a ∧ b ∧ ...)
            for a in fs: cl.append([-v, a])
            cl.append([v] + [-a for a in fs])
        elif g[0] == "or":     # v <-> (a ∨ b ∨ ...)
            cl.append([-v] + fs)
            for a in fs: cl.append([v, -a])
        elif g[0] == "imp":    # v <-> (¬a ∨ b)
            a, b = fs
            cl.append([-v, -a, b]); cl.append([v, a]); cl.append([v, -b])
        else:                  # iff: v <-> (a <-> b)
            a, b = fs
            cl.extend([[-v, -a, b], [-v, a, -b], [v, a, b], [v, -a, -b]])
        return v

    raiz = lit(f)
    return cl, cont[0], raiz


def tamanho_ingenuo(f):
    """Nº de cláusulas da FNC por distribuição (sem variáveis novas), para comparar com Tseitin."""
    def nnf(g, neg=False):
        t = g[0]
        if t == "var": return ("var", g[1], neg)
        if t == "not": return nnf(g[1], not neg)
        if t == "imp": return nnf(("or", ("not", g[1]), g[2]), neg)
        if t == "iff": return nnf(("and", ("imp", g[1], g[2]), ("imp", g[2], g[1])), neg)
        filhos = [nnf(x, neg) for x in g[1:]]
        return (("or" if (t == "and") == neg else "and"),) + tuple(filhos)

    def n(g):
        if g[0] == "var": return 1
        if g[0] == "and": return sum(n(x) for x in g[1:])
        p = 1
        for x in g[1:]: p *= n(x)
        return p
    return n(nnf(f))
