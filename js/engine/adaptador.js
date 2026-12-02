/* adaptador.js — ÚNICO ponto de contato entre a página e o motor de inferência (js/motor/*).
   O jogo dispara eventos por id; aqui cada evento é montado com resultados REAIS do motor, calculados
   sobre o caso oficial (casos/oficial.json). Os textos explicativos ficam em data/painel-textos.js.
   Se o motor não carregar, o evento aparece com origem "aguardando" e sem nenhum valor inventado. */
(function () {
  var GE = window.GE, M = GE.M;
  var R = null, cache = {};

  function copia(o) { return JSON.parse(JSON.stringify(o)); }

  /* extrai do texto das regras todas as cláusulas de um predicado (como estão no motor) */
  GE.regraTexto = function (nome) {
    var linhas = M.REGRAS.split("\n"), saida = [], dentro = false, ini = new RegExp("^" + nome + "\\(");
    linhas.forEach(function (l) {
      if (!dentro && ini.test(l)) dentro = true;
      if (dentro) { saida.push(l); if (/\.\s*$/.test(l)) dentro = false; }
    });
    return saida.join("\n");
  };

  function montarR() {
    var dados = copia(window.GE_CASOS.oficial), c = new M.Caso(dados), memo = {}, satc = null, provas = {};
    var cls = M.clausulas(dados);
    R = {
      c: c,
      nFatos: cls.filter(function (x) { return !x.corpo.length; }).length,
      nRegras: cls.filter(function (x) { return x.corpo.length; }).length,
      pessoas: M.pessoasDo(dados), salas: M.salasDo(dados),
      q: function (t) { return memo[t] || (memo[t] = c.consultar(t)); },
      prova: function (t) { return provas[t] || (provas[t] = c.prova(t)); },
      fatos: function (pred) { return M.fatosTexto(dados).split("\n").filter(function (l) { return l.indexOf(pred + "(") === 0; }).join("\n"); },
      regra: GE.regraTexto
    };
    Object.defineProperty(R, "provaSusp", { get: function () { return R.prova("suspeito(guarda)"); } });
    Object.defineProperty(R, "sat", { get: function () { return satc || (satc = c.satTodos()); } });
    Object.defineProperty(R, "analise", { get: function () { return memo.__an || (memo.__an = c.analise()); } });
    Object.defineProperty(R, "satSusp", { get: function () { return memo.__ss || (memo.__ss = c.satSuspeitos()); } });
    Object.defineProperty(R, "dimacsGuarda", { get: function () { return memo.__dg || (memo.__dg = new M.SAT.Codificacao(dados, "guarda").dimacs()); } });
    Object.defineProperty(R, "consequencia", { get: function () { return memo.__co || (memo.__co = M.SAT.consequencia(dados, "guarda", "galeria", 20)); } });
    return R;
  }

  var carregado = !!(M && M.Caso && GE.EVENTOS_MODELO);
  GE.EVENTOS = (GE.EVENTOS_MODELO || []).map(function (m) { return { id: m.id, ordem: m.ordem, conceito: m.conceito, acao: m.acao }; });

  GE.motor = {
    conectado: carregado,
    descricao: carregado ? "Motor próprio em JavaScript (SLD + DPLL), idêntico ao motor em Python (paridade testada)." : "Motor não carregou.",
    obter: function (id) {
      if (cache[id]) return cache[id];
      var m = (GE.EVENTOS_MODELO || []).filter(function (e) { return e.id === id; })[0];
      if (!m) return null;
      if (!carregado) {
        return { id: m.id, ordem: m.ordem, conceito: m.conceito, acao: m.acao, origem: "aguardando",
          texto: { aconteceu: "O motor de inferência não carregou nesta página.", relacao: "" }, formal: [] };
      }
      try {
        var parte = m.montar(R || montarR());
        cache[id] = { id: m.id, ordem: m.ordem, conceito: m.conceito, acao: m.acao, origem: "motor",
          texto: parte.texto, formal: parte.formal, extra: parte.extra, raciocinio: parte.raciocinio };
      } catch (e) {
        if (window.console) console.error("Falha ao montar o evento " + id, e);
        return { id: m.id, ordem: m.ordem, conceito: m.conceito, acao: m.acao, origem: "aguardando",
          texto: { aconteceu: "O motor falhou ao calcular este conceito: " + e.message, relacao: "" }, formal: [] };
      }
      return cache[id];
    },
    /* cria um caso do motor a partir de dados JSON (usado pelo Laboratório) */
    caso: function (dados) { return new M.Caso(copia(dados)); }
  };

  /* O que o jogador acabou de encontrar (um depoimento ou os registros de uma pista), descrito com os fatos
     que o motor leu do caso. Nada é escrito à mão: se o fato não estiver na base do motor, não é mostrado. */
  var nomeDe = function (p) { var c = GE.PERSONAGEM[p]; return c ? c.nome : p; };
  GE.fatoJogo = function (ctx) {
    if (!ctx || !carregado) return null;
    var linhas = M.fatosTexto(window.GE_CASOS.oficial).split("\n");
    var tem = function (l) { return linhas.indexOf(l) >= 0; };
    if (ctx.tipo === "depoimento") {
      var d = ctx.dep, l = "depoimento(" + d.join(", ") + ").";
      if (!tem(l)) return null;
      return { acao: "Você ouviu o depoimento de " + nomeDe(d[0]) + ".", exemplo: d[0] !== "guarda",
        aconteceu: nomeDe(d[0]) + " diz que ficou em " + GE.nomeSala(d[1]) + " das " + GE.hora(d[2]) + " às " + GE.hora(d[3]) + ". O motor guardou a frase como um fato de depoimento/4, que é uma hipótese: só vale se nenhum registro confiável a contrariar.",
        formal: [{ rotulo: "Fato lido da base", codigo: l, nota: "pessoa, sala, de, até (minutos depois das 21h)" }] };
    }
    if (ctx.tipo === "registro") {
      var fs = [], pes = [];
      ctx.regs.forEach(function (r) { var f = "registro(" + r.join(", ") + ")."; if (tem(f)) { fs.push(f); if (pes.indexOf(r[0]) < 0) pes.push(r[0]); } });
      if (!fs.length) return null;
      var itens = ctx.regs.map(function (r) { return nomeDe(r[0]) + " em " + GE.nomeSala(r[1]) + " às " + GE.hora(r[2]); });
      return { acao: ctx.pista ? "Você examinou: " + ctx.pista + "." : "Você encontrou um registro.", exemplo: !(pes.length === 1 && pes[0] === "guarda"),
        aconteceu: (fs.length === 1 ? "Esta pista traz um registro: " : "Esta pista traz " + fs.length + " registros: ") + itens.join("; ") + ". Cada linha virou um fato de registro/3, tratado como confiável.",
        formal: [{ rotulo: "Fatos lidos da base", codigo: fs.join("\n"), nota: "pessoa, sala, minutos depois das 21h" }] };
    }
    if (ctx.tipo === "fora") {
      var lig = (ctx.liga || []).filter(tem), cod = lig.length ? lig.join("\n") : null;
      return { acao: "Você ouviu " + nomeDe(ctx.quem) + ".", exemplo: false,
        aconteceu: nomeDe(ctx.quem) + " " + ctx.resumo + " Isso ajuda o detetive a se orientar, mas não é um registro nem um depoimento de lugar e hora, então o motor não tem um fato para guardar." + (lig.length ? " O que dá para conferir: a base já tem os registros abaixo, que são coerentes com a frase, mas a frase em si não entra como fato." : ""),
        formal: cod ? [{ rotulo: "Fatos que a base já tem sobre isso", codigo: cod }] : [] };
    }
    return null;
  };

  /* um evento do jogo chega ao painel por aqui; só registra o histórico se for novo */
  GE.disparar = function (id, ctx) {
    var ev = GE.motor.obter(id);
    if (!ev) return;
    var novo = GE.estado.historico.indexOf(id) < 0;
    if (novo) GE.estado.historico.push(id);
    GE.estado.atual = id;
    GE.salvar();
    GE.bus.emit("evento", { ev: ev, novo: novo, fato: GE.fatoJogo(ctx) });
  };
})();
