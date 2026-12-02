/* M4 (JS) — Tseitin: fórmula proposicional -> FNC com variáveis auxiliares. Port fiel de motor/tseitin.py. */
(function (root) {
  "use strict";
  const GE = (root.GE = root.GE || {});
  const M = GE.M;
  const TOK = /\s*(<->|->|!|&|\||\(|\)|[A-Za-z_][A-Za-z0-9_]*\s*\([^()]*\)|[A-Za-z_][A-Za-z0-9_]*)/y;

  function lerFormula(texto) {
    texto = texto.trim();
    const toks = []; let pos = 0;
    while (pos < texto.length) {
      TOK.lastIndex = pos; const m = TOK.exec(texto);
      if (!m) throw new Error("não entendi a fórmula perto de: " + JSON.stringify(texto.slice(pos, pos + 12)));
      toks.push(/[A-Za-z_]/.test(m[1][0]) ? m[1].replace(/\s+/g, "") : m[1]);
      pos = TOK.lastIndex;
    }
    let i = 0;
    const ver = () => (i < toks.length ? toks[i] : null);
    const come = (t) => { const v = ver(); if (v === null || (t !== undefined && v !== t)) throw new Error("esperava " + JSON.stringify(t) + " e achei " + JSON.stringify(v)); i++; return v; };
    const eq = () => { let a = imp(); while (ver() === "<->") { come(); a = ["iff", a, imp()]; } return a; };
    const imp = () => { const a = ou(); if (ver() === "->") { come(); return ["imp", a, imp()]; } return a; };
    const ou = () => { const fs = [e()]; while (ver() === "|") { come(); fs.push(e()); } return fs.length === 1 ? fs[0] : ["or", ...fs]; };
    const e = () => { const fs = [nao()]; while (ver() === "&") { come(); fs.push(nao()); } return fs.length === 1 ? fs[0] : ["and", ...fs]; };
    const nao = () => {
      if (ver() === "!") { come(); return ["not", nao()]; }
      if (ver() === "(") { come(); const f = eq(); come(")"); return f; }
      const v = ver();
      if (v === null || ["&", "|", ")", "->", "<->"].includes(v)) throw new Error("fórmula incompleta");
      come(); return ["var", v];
    };
    if (!toks.length) throw new Error("fórmula vazia");
    const f = eq();
    if (ver() !== null) throw new Error("sobrou texto: " + JSON.stringify(ver()));
    return f;
  }
  function mostrar(f) {
    const t = f[0];
    if (t === "var") return f[1];
    if (t === "not") return "!" + (["var", "not"].includes(f[1][0]) ? mostrar(f[1]) : "(" + mostrar(f[1]) + ")");
    if (t === "and" || t === "or") return "(" + f.slice(1).map(mostrar).join(t === "and" ? " & " : " | ") + ")";
    return "(" + mostrar(f[1]) + (t === "imp" ? " -> " : " <-> ") + mostrar(f[2]) + ")";
  }
  function atomos(f, acc = []) {
    if (f[0] === "var") { if (!acc.includes(f[1])) acc.push(f[1]); } else f.slice(1).forEach((x) => atomos(x, acc));
    return acc;
  }
  function tseitin(f, idxAtomo, primeiraAux) {
    const cl = [], memo = new Map(); let cont = 0;
    const lit = (g) => {
      if (g[0] === "var") return idxAtomo(g[1]);
      if (g[0] === "not") return -lit(g[1]);
      const chave = JSON.stringify(g);
      if (memo.has(chave)) return memo.get(chave);
      const fs = g.slice(1).map(lit);
      const v = primeiraAux + cont; cont++; memo.set(chave, v);
      if (g[0] === "and") { fs.forEach((a) => cl.push([-v, a])); cl.push([v, ...fs.map((a) => -a)]); }
      else if (g[0] === "or") { cl.push([-v, ...fs]); fs.forEach((a) => cl.push([v, -a])); }
      else if (g[0] === "imp") { const [a, b] = fs; cl.push([-v, -a, b], [v, a], [v, -b]); }
      else { const [a, b] = fs; cl.push([-v, -a, b], [-v, a, -b], [v, a, b], [v, -a, -b]); }
      return v;
    };
    const raiz = lit(f);
    return { clausulas: cl, nAux: cont, raiz };
  }
  function tamanhoIngenuo(f) {
    const nnf = (g, neg = false) => {
      const t = g[0];
      if (t === "var") return ["var", g[1], neg];
      if (t === "not") return nnf(g[1], !neg);
      if (t === "imp") return nnf(["or", ["not", g[1]], g[2]], neg);
      if (t === "iff") return nnf(["and", ["imp", g[1], g[2]], ["imp", g[2], g[1]]], neg);
      return [(t === "and") === neg ? "or" : "and", ...g.slice(1).map((x) => nnf(x, neg))];
    };
    const n = (g) => {
      if (g[0] === "var") return 1;
      if (g[0] === "and") return g.slice(1).reduce((s, x) => s + n(x), 0);
      return g.slice(1).reduce((p, x) => p * n(x), 1);
    };
    return n(nnf(f));
  }

  /* pergunta sobre uma fórmula livre nos átomos x(sala,minuto) de uma pessoa (ver motor/sat.py: formula) */
  function formula(caso, pessoa, texto, comDepoimento = false) {
    const S = M.SAT, f = lerFormula(texto), cod = new S.Codificacao(caso, pessoa), itens = new Map(cod.itens);
    if (comDepoimento) for (const [p, s, de, ate] of caso.depoimentos) if (p === pessoa) itens.set("depoimento: " + s + " dos minutos " + de + " a " + ate, cod.depoimento(s, de, ate));
    const base = cod.clausulas(itens), primeira = cod.idx.size + 1;
    const atomoVar = (nome) => {
      const m = /^x\(([\p{L}\p{N}_]+),(-?\d+)\)$/u.exec(nome);
      if (!m) throw new Error("átomo inválido: " + JSON.stringify(nome) + ". Use x(sala,minuto), por exemplo x(hall,20).");
      const s = m[1], t = Number(m[2]);
      if (!cod.locais.includes(s)) throw new Error("sala desconhecida: " + JSON.stringify(s) + " (salas: " + cod.locais.join(", ") + ")");
      if (!(cod.tmin <= t && t <= cod.tmax)) throw new Error("minuto " + t + " fora do intervalo modelado (" + cod.tmin + " a " + cod.tmax + ")");
      return cod.x(s, t);
    };
    const ts = tseitin(f, atomoVar, primeira), nvars = cod.idx.size + ts.nAux;
    const res = { formula: mostrar(f), atomos: atomos(f), auxiliares: ts.nAux, clausulas_tseitin: ts.clausulas.length, clausulas_ingenuas: tamanhoIngenuo(f), variaveis: nvars };
    const sat = (extra) => { const sv = new S.Solver(nvars, [...base, ...ts.clausulas, ...extra]); const [ok, modelo] = sv.resolverEDesfazer(); return [!!ok, modelo]; };
    if (!sat([])[0]) { res.resposta = "inconsistente"; return res; }
    const [pode, modelo] = sat([[ts.raiz]]), [nega] = sat([[-ts.raiz]]);
    if (!pode) { res.resposta = "impossivel"; res.refutacao = "base ∧ F é insatisfatível"; }
    else if (!nega) { res.resposta = "necessaria"; res.refutacao = "base ∧ ¬F é insatisfatível (refutação)"; }
    else res.resposta = "possivel";
    if (pode) res.trajetoria = S.trajetoria(cod, modelo);
    return res;
  }
  Object.assign(M.SAT, { lerFormula, tseitin, formula, tamanhoIngenuo, mostrarFormula: mostrar, atomosDe: atomos });
})(typeof window !== "undefined" ? window : globalThis);
