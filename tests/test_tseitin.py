"""Tseitin (M4): equivalência com tabela-verdade, preservação do nº de modelos, e uso no domínio do museu."""
import itertools
import json
import os
import random
import sys

import pytest

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
from motor import sat as SAT  # noqa: E402
from motor.tseitin import ler_formula, mostrar, atomos, tseitin, tamanho_ingenuo  # noqa: E402

OFICIAL = json.load(open(os.path.join(RAIZ, "casos", "oficial.json"), encoding="utf-8"))


def avalia(f, v):
    t = f[0]
    if t == "var": return v[f[1]]
    if t == "not": return not avalia(f[1], v)
    if t == "and": return all(avalia(x, v) for x in f[1:])
    if t == "or": return any(avalia(x, v) for x in f[1:])
    if t == "imp": return (not avalia(f[1], v)) or avalia(f[2], v)
    return avalia(f[1], v) == avalia(f[2], v)


def aleatoria(rng, nomes, prof):
    if prof == 0 or rng.random() < 0.25:
        return ("var", rng.choice(nomes))
    op = rng.choice(["not", "and", "or", "imp", "iff"])
    if op == "not": return ("not", aleatoria(rng, nomes, prof - 1))
    if op in ("imp", "iff"): return (op, aleatoria(rng, nomes, prof - 1), aleatoria(rng, nomes, prof - 1))
    return (op,) + tuple(aleatoria(rng, nomes, prof - 1) for _ in range(rng.choice([2, 3])))


def modelos_cnf(clausulas, nvars, n_atomos):
    """Modelos da CNF por força bruta, projetados nos n_atomos primeiros (todos distintos devem ser únicos)."""
    cont = []
    for bits in itertools.product([False, True], repeat=nvars):
        if all(any((bits[abs(l) - 1] if l > 0 else not bits[abs(l) - 1]) for l in c) for c in clausulas):
            cont.append(bits[:n_atomos])
    return cont


def test_leitura_e_precedencia():
    assert ler_formula("a | b & c") == ("or", ("var", "a"), ("and", ("var", "b"), ("var", "c")))
    assert ler_formula("a -> b -> c") == ("imp", ("var", "a"), ("imp", ("var", "b"), ("var", "c")))
    assert ler_formula("!(a & b)") == ("not", ("and", ("var", "a"), ("var", "b")))
    assert ler_formula("x(hall, 20) <-> x(cafe,5)")[0] == "iff"
    assert atomos(ler_formula("x(hall, 20) & !x(cafe,5)")) == ["x(hall,20)", "x(cafe,5)"]


@pytest.mark.parametrize("ruim", ["", "a &", "(a", "a b", "-> a", "x(hall"])
def test_formula_invalida_e_recusada(ruim):
    with pytest.raises(ValueError):
        ler_formula(ruim)


def test_tseitin_equivale_a_tabela_verdade_e_preserva_modelos():
    rng = random.Random(7)
    nomes = ["a", "b", "c", "d"]
    for _ in range(120):
        f = aleatoria(rng, nomes, 3)
        at = atomos(f)
        idx = {n: i + 1 for i, n in enumerate(at)}
        cl, n_aux, raiz = tseitin(f, idx.get, len(at) + 1)
        cnf = cl + [[raiz]]
        esperados = [b for b in itertools.product([False, True], repeat=len(at)) if avalia(f, dict(zip(at, b)))]
        obtidos = modelos_cnf(cnf, len(at) + n_aux, len(at))
        # mesma satisfatibilidade, mesmos modelos nos átomos e nenhum modelo repetido (cada g é definida por ↔)
        assert sorted(obtidos) == sorted(esperados), mostrar(f)


def test_tseitin_e_linear_onde_a_distribuicao_explode():
    # (a1 ∧ b1) ∨ (a2 ∧ b2) ∨ ... ∨ (a8 ∧ b8): a FNC por distribuição tem 2^8 cláusulas
    partes = ["(a%d & b%d)" % (i, i) for i in range(1, 9)]
    f = ler_formula(" | ".join(partes))
    at = atomos(f)
    idx = {n: i + 1 for i, n in enumerate(at)}
    cl, n_aux, _ = tseitin(f, idx.get, len(at) + 1)
    assert tamanho_ingenuo(f) == 256
    assert len(cl) <= 3 * 8 + 9 and n_aux == 9


def test_formula_no_museu_necessaria_impossivel_possivel():
    # o guarda foi visto na galeria no minuto 20 (registro confiável)
    assert SAT.formula(OFICIAL, "guarda", "x(galeria,20)")["resposta"] == "necessaria"
    assert SAT.formula(OFICIAL, "guarda", "x(cafe,20) | x(hall,20)")["resposta"] == "impossivel"
    assert SAT.formula(OFICIAL, "guarda", "x(galeria,20) -> x(hall,22)")["resposta"] == "possivel"
    # o corredor galeria-hall leva 2 min: se estava na galeria no 20, não estava no hall no 21
    assert SAT.formula(OFICIAL, "guarda", "x(galeria,20) -> !x(hall,21)")["resposta"] == "necessaria"
    r = SAT.formula(OFICIAL, "guarda", "x(hall,22) <-> x(hall,23)")
    assert r["resposta"] == "possivel" and r["trajetoria"]


def test_formula_com_depoimento_e_inconsistencia():
    assert SAT.formula(OFICIAL, "guarda", "x(cafe,20)", com_depoimento=True)["resposta"] == "inconsistente"
    inc = json.load(open(os.path.join(RAIZ, "casos", "inconsistente.json"), encoding="utf-8"))
    assert SAT.formula(inc, "curadora", "x(galeria,10)")["resposta"] == "inconsistente"


def test_atomo_invalido_e_recusado():
    with pytest.raises(ValueError):
        SAT.formula(OFICIAL, "guarda", "x(cozinha,20)")
    with pytest.raises(ValueError):
        SAT.formula(OFICIAL, "guarda", "x(hall,9999)")
    with pytest.raises(ValueError):
        SAT.formula(OFICIAL, "guarda", "foo")
