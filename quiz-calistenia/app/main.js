/* App de membros: SPA com rotas por hash, sem dependências. */
(function () {
  "use strict";

  var C = window.APP_CONFIG, EX = window.EXERCISES, WK = window.WORKOUTS;
  var KEY = "membros:v1";
  var QUIZ_KEY = "quiz:Calistenia 40+";
  var view = document.getElementById("view");
  var tabs = document.getElementById("tabs");
  var player = null; // estado do player de treino ativo

  /* ---------------- estado ---------------- */
  var S = load();
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    s = s || { email: "", name: "", profile: null, start: null, done: {}, weights: [], theme: "light" };
    if (!s.profile) s.profile = fromQuiz();
    return s;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  // O quiz roda no mesmo domínio: reaproveita as respostas dele como perfil.
  function fromQuiz() {
    try {
      var q = JSON.parse(localStorage.getItem(QUIZ_KEY));
      if (!q || !q.answers) return null;
      var a = q.answers;
      return {
        nivel: a.preferencia || "Intermediário",
        dores: Array.isArray(a.dor) ? a.dor : [],
        alimentacao: a.alimentacao || "Sem restrições",
        objetivo: a.objetivo || "",
        areas: Array.isArray(a.areas) ? a.areas : [],
        peso: num(a.pesoatual), meta: num(a.pesodesejado), altura: num(a.altura),
        idade: a.idade || ""
      };
    } catch (e) { return null; }
  }

  /* ---------------- utils ---------------- */
  function num(v) { var n = parseFloat(v); return isNaN(n) ? null : n; }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function today() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function mmss(s) { s = Math.max(0, Math.round(s)); return pad(Math.floor(s / 60)) + ":" + pad(s % 60); }
  function firstName() { return (S.name || "").split(" ")[0] || "aluno"; }
  function go(h) { location.hash = h; }
  function applyTheme() { document.documentElement.dataset.theme = S.theme === "dark" ? "dark" : "light"; }

  /* ---------------- programa ---------------- */
  var PAIN = { "Costas/lombar": "back", "Joelhos/pernas": "knee", "Ombros/pescoço": "shoulder" };
  function painTags() { return (S.profile && S.profile.dores || []).map(function (d) { return PAIN[d]; }).filter(Boolean); }
  function swap(id) {
    var ex = EX[id], tags = painTags();
    if (ex && ex.avoid && ex.alt && ex.avoid.some(function (t) { return tags.indexOf(t) > -1; })) return ex.alt;
    return id;
  }
  // Se a troca por dor gerar exercício repetido, usa um substituto de baixo impacto ainda não usado.
  var SAFE = ["ponte_gluteo", "elevacao_quadril_unilateral", "bird_dog", "dead_bug", "panturrilha", "prancha_lateral", "abdominal_sentado"];
  function dedupe(list) {
    var out = [];
    list.forEach(function (id) {
      if (out.indexOf(id) < 0) { out.push(id); return; }
      var alt = SAFE.filter(function (x) { return out.indexOf(x) < 0 && list.indexOf(x) < 0 && swap(x) === x; })[0];
      if (alt) out.push(alt);
    });
    return out;
  }
  function level() { return window.LEVELS[(S.profile && S.profile.nivel) || "Intermediário"] || window.LEVELS["Intermediário"]; }

  function dayInfo(n) {
    var week = Math.floor((n - 1) / 7);
    var type = window.WEEK_PATTERN[(n - 1) % 7];
    var w = WK[type], L = level();
    var work = w.mobility ? 40 : L.work + week * 5;
    var sets = w.mobility ? 1 : Math.min(L.sets + (week >= 2 ? 1 : 0), 4);
    var main = dedupe(w.main.map(swap));
    // foco em abdômen: um exercício extra de core
    if (!w.mobility && S.profile && (S.profile.areas || []).indexOf("Abdômen") > -1 && main.indexOf("dead_bug") < 0) main.push("dead_bug");
    return { n: n, week: week, type: type, title: w.title, emoji: w.emoji, mobility: !!w.mobility, warmup: w.warmup.map(swap), main: main, cooldown: w.cooldown.map(swap), work: work, rest: L.rest, sets: sets };
  }
  function buildSequence(d) {
    var seq = [];
    d.warmup.forEach(function (id) { seq.push({ kind: "work", id: id, set: 1, sets: 1, dur: 30, phase: "Aquecimento" }); });
    d.main.forEach(function (id) {
      for (var s = 1; s <= d.sets; s++) {
        seq.push({ kind: "work", id: id, set: s, sets: d.sets, dur: d.work, phase: d.mobility ? "Mobilidade" : "Treino" });
        seq.push({ kind: "rest", id: id, dur: d.rest });
      }
    });
    d.cooldown.forEach(function (id) { seq.push({ kind: "work", id: id, set: 1, sets: 1, dur: 40, phase: "Alongamento" }); });
    if (seq.length && seq[seq.length - 1].kind === "rest") seq.pop();
    // descanso aponta para o próximo exercício
    seq.forEach(function (it, i) { if (it.kind === "rest") it.next = (seq[i + 1] || {}).id; });
    return seq;
  }
  function seqDuration(seq) { return seq.reduce(function (a, b) { return a + b.dur; }, 0); }
  function currentDay() { for (var i = 1; i <= 28; i++) if (!S.done[i]) return i; return 28; }
  function doneCount() { return Object.keys(S.done).filter(function (k) { return /^\d+$/.test(k); }).length; }
  function streak() {
    var dates = {}; Object.keys(S.done).forEach(function (k) { dates[S.done[k].date] = 1; });
    var n = 0, d = new Date();
    if (!dates[today()]) d.setDate(d.getDate() - 1);
    for (;;) {
      var s = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
      if (!dates[s]) break; n++; d.setDate(d.getDate() - 1);
    }
    return n;
  }
  function totalMinutes() { return Math.round(Object.keys(S.done).reduce(function (a, k) { return a + (S.done[k].secs || 0); }, 0) / 60); }

  /* ---------------- componentes ---------------- */
  function media(ex, cls) {
    if (ex.video) return '<div class="media ' + (cls || "") + '"><video src="' + esc(ex.video) + '" autoplay loop muted playsinline></video></div>';
    if (ex.img) return '<div class="media ' + (cls || "") + '"><img src="' + esc(ex.img) + '" alt=""></div>';
    return '<div class="media ' + (cls || "") + '"><span>' + esc(ex.emoji) + "</span></div>";
  }
  function header(title, back) {
    return '<header class="top">' + (back ? '<a class="icon-btn" href="' + back + '" aria-label="Voltar">‹</a>' : '<span class="icon-btn ghost"></span>') +
      "<h1>" + esc(title) + '</h1><span class="icon-btn ghost"></span></header>';
  }
  function ring(pct, label) {
    var r = 34, c = 2 * Math.PI * r;
    return '<svg class="ring" viewBox="0 0 80 80"><circle cx="40" cy="40" r="' + r + '" class="ring-bg"/><circle cx="40" cy="40" r="' + r +
      '" class="ring-fg" stroke-dasharray="' + c + '" stroke-dashoffset="' + (c * (1 - pct)) + '"/><text x="40" y="45" text-anchor="middle">' + label + "</text></svg>";
  }

  /* ---------------- telas ---------------- */
  var routes = {
    login: function () {
      tabs.hidden = true;
      view.innerHTML =
        '<div class="login">' +
        '<div class="brand"><span class="brand-word">CALISTENIA</span><span class="brand-badge">40+</span></div>' +
        '<h2>Bem-vindo à sua área de membros</h2><p class="muted">Use o e-mail que você cadastrou na compra.</p>' +
        '<form id="lf"><label>Seu nome<input name="name" required autocomplete="given-name" placeholder="Como quer ser chamado?"></label>' +
        '<label>E-mail<input name="email" type="email" required autocomplete="email" placeholder="seu@email.com"></label>' +
        '<p class="err" id="lerr" hidden>E-mail não encontrado. Use o mesmo e-mail da compra ou fale com o suporte.</p>' +
        '<button class="btn" type="submit">Entrar</button></form>' +
        '<a class="link" href="' + wa() + '" target="_blank" rel="noopener">Precisa de ajuda? Fale com o suporte</a></div>';
      document.getElementById("lf").addEventListener("submit", function (e) {
        e.preventDefault();
        var f = new FormData(e.target), email = String(f.get("email")).trim().toLowerCase();
        if (C.allowedEmails.length && C.allowedEmails.map(function (x) { return x.toLowerCase(); }).indexOf(email) < 0) {
          document.getElementById("lerr").hidden = false; return;
        }
        S.email = email; S.name = String(f.get("name")).trim();
        if (!S.start) S.start = today();
        save();
        go(S.profile ? "#/" : "#/setup");
      });
    },

    setup: function () {
      tabs.hidden = true;
      var p = S.profile || {};
      function opts(name, list, cur, multi) {
        return list.map(function (v) {
          var on = multi ? (cur || []).indexOf(v) > -1 : cur === v;
          return '<label class="chip"><input type="' + (multi ? "checkbox" : "radio") + '" name="' + name + '" value="' + esc(v) + '"' + (on ? " checked" : "") + "><span>" + esc(v) + "</span></label>";
        }).join("");
      }
      view.innerHTML = header("Montar meu plano") +
        '<form id="sf" class="pad setup">' +
        "<h3>Intensidade</h3><div class=\"chips\">" + opts("nivel", ["Bem leve", "Intermediário", "Mais ativo"], p.nivel || "Intermediário") + "</div>" +
        "<h3>Sente dor em alguma área?</h3><div class=\"chips\">" + opts("dores", ["Costas/lombar", "Joelhos/pernas", "Ombros/pescoço"], p.dores, true) + "</div>" +
        "<h3>Preferência alimentar</h3><div class=\"chips\">" + opts("alimentacao", Object.keys(window.NUTRITION.menus), p.alimentacao || "Sem restrições") + "</div>" +
        '<h3>Peso atual (kg)</h3><input class="field" name="peso" type="number" inputmode="decimal" min="35" max="250" value="' + (p.peso || "") + '">' +
        '<h3>Meta (kg)</h3><input class="field" name="meta" type="number" inputmode="decimal" min="35" max="250" value="' + (p.meta || "") + '">' +
        '<button class="btn" type="submit">Salvar e começar</button></form>';
      document.getElementById("sf").addEventListener("submit", function (e) {
        e.preventDefault();
        var f = new FormData(e.target);
        S.profile = Object.assign({}, p, {
          nivel: f.get("nivel"), dores: f.getAll("dores"), alimentacao: f.get("alimentacao"),
          peso: num(f.get("peso")), meta: num(f.get("meta"))
        });
        if (S.profile.peso && !S.weights.length) S.weights.push({ d: today(), kg: S.profile.peso });
        save(); go("#/");
      });
    },

    home: function () {
      var n = currentDay(), d = dayInfo(n), seq = buildSequence(d), dc = doneCount();
      var doneToday = Object.keys(S.done).some(function (k) { return S.done[k].date === today(); });
      var week = Math.floor((n - 1) / 7), strip = "";
      for (var i = week * 7 + 1; i <= week * 7 + 7; i++) {
        var di = dayInfo(i);
        strip += '<a href="#/dia/' + i + '" class="day' + (S.done[i] ? " done" : "") + (i === n ? " now" : "") + '"><small>Dia</small><b>' + i + "</b><span>" + (S.done[i] ? "✓" : di.emoji) + "</span></a>";
      }
      view.innerHTML =
        '<header class="hello"><div><small class="muted">' + saud() + ",</small><h1>" + esc(firstName()) + ' 👋</h1></div><a href="#/perfil" class="avatar">' + esc(firstName().charAt(0).toUpperCase()) + "</a></header>" +
        '<div class="pad stack">' +
        '<section class="card plan"><div>' + ring(dc / 28, dc + "/28") + '</div><div><small class="muted">Desafio de 28 dias</small><h3>' + esc(window.WEEK_THEMES[week].title) + "</h3><p class=\"muted\">" + esc(window.WEEK_THEMES[week].text) + "</p></div></section>" +
        '<div class="strip">' + strip + "</div>" +
        '<section class="card today">' + (doneToday ? '<div class="badge ok">✓ Você já treinou hoje · próximo treino</div>' : '<div class="badge">Treino de hoje</div>') +
        '<h2>' + d.emoji + " Dia " + n + " · " + esc(d.title) + '</h2><p class="muted">' + Math.round(seqDuration(seq) / 60) + " min · " + d.main.length + " exercícios · " + (d.mobility ? "baixo impacto" : d.sets + " séries") + "</p>" +
        '<a class="btn" href="#/play/' + n + '">▶ Começar treino</a><a class="link center" href="#/dia/' + n + '">Ver exercícios</a></section>' +
        '<div class="stats"><div><b>' + streak() + "</b><small>dias seguidos 🔥</small></div><div><b>" + dc + "</b><small>treinos</small></div><div><b>" + totalMinutes() + "</b><small>minutos</small></div></div>" +
        '<h3 class="sec">Bônus</h3><div class="hscroll">' + Object.keys(window.BONUS_ROUTINES).map(function (k) {
          var b = window.BONUS_ROUTINES[k]; return '<a class="mini" href="#/play/b-' + k + '"><span>' + b.emoji + "</span><b>" + esc(b.title) + "</b></a>";
        }).join("") + '<a class="mini" href="#/alimentacao"><span>🥗</span><b>Guia alimentar</b></a></div>' +
        '<section class="card tip"><b>💡 Dica do dia</b><p>' + esc(tipOfDay()) + "</p></section>" +
        "</div>";
    },

    programa: function () {
      var html = header("Seu programa") + '<div class="pad stack">';
      window.WEEK_THEMES.forEach(function (w, wi) {
        html += '<section class="card"><h3>' + esc(w.title) + '</h3><p class="muted">' + esc(w.text) + '</p><div class="days">';
        for (var i = wi * 7 + 1; i <= wi * 7 + 7; i++) {
          var d = dayInfo(i);
          html += '<a href="#/dia/' + i + '" class="drow' + (S.done[i] ? " done" : "") + (i === currentDay() ? " now" : "") + '"><span class="dnum">' + (S.done[i] ? "✓" : i) +
            '</span><span class="dtitle">' + d.emoji + " " + esc(d.title) + '</span><span class="dmin">' + Math.round(seqDuration(buildSequence(d)) / 60) + " min</span></a>";
        }
        html += "</div></section>";
      });
      view.innerHTML = html + "</div>";
    },

    dia: function (n) {
      n = Math.max(1, Math.min(28, parseInt(n, 10) || 1));
      var d = dayInfo(n);
      function list(title, ids, extra) {
        if (!ids.length) return "";
        return '<h3 class="sec">' + title + "</h3>" + ids.map(function (id) {
          var e = EX[id]; return '<a class="exrow" href="#/exercicio/' + id + '">' + media(e, "sm") + "<div><b>" + esc(e.name) + "</b><small>" + esc(e.muscles) + " · " + extra + "</small></div><span>›</span></a>";
        }).join("");
      }
      view.innerHTML = header("Dia " + n, "#/programa") + '<div class="pad stack">' +
        '<section class="card"><h2>' + d.emoji + " " + esc(d.title) + '</h2><p class="muted">' + Math.round(seqDuration(buildSequence(d)) / 60) + " min · " + (d.mobility ? "sem impacto" : d.sets + " séries de " + d.work + "s, descanso de " + d.rest + "s") + "</p>" +
        (painTags().length ? '<p class="note">🛡️ Exercícios adaptados para as áreas de dor que você informou.</p>' : "") + "</section>" +
        list("Aquecimento", d.warmup, "30s") + list(d.mobility ? "Sequência" : "Treino principal", d.main, d.sets + "×" + d.work + "s") + list("Alongamento", d.cooldown, "40s") +
        '<a class="btn" href="#/play/' + n + '">▶ ' + (S.done[n] ? "Refazer treino" : "Começar treino") + "</a></div>";
    },

    exercicio: function (id) {
      var e = EX[id]; if (!e) return go("#/");
      view.innerHTML = header("Exercício", "javascript:history.back()") + '<div class="pad stack">' + media(e, "lg") +
        "<h2>" + esc(e.name) + '</h2><p class="muted">' + esc(e.muscles) + "</p>" +
        '<section class="card"><h3>Como fazer</h3><ol class="steps">' + e.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol></section>" +
        '<section class="card tip"><b>🎯 Dica</b><p>' + esc(e.tip) + "</p></section>" +
        (e.easier && e.easier !== "—" ? '<section class="card"><b>🟢 Versão mais fácil</b><p>' + esc(e.easier) + "</p></section>" : "") + "</div>";
    },

    alimentacao: function () {
      var N = window.NUTRITION, pref = (S.profile && S.profile.alimentacao) || "Sem restrições";
      var menu = N.menus[pref] || N.menus["Sem restrições"];
      var agua = S.profile && S.profile.peso ? (S.profile.peso * 0.035).toFixed(1) + " litros" : "2 a 3 litros";
      view.innerHTML = header("Guia alimentar") + '<div class="pad stack">' +
        '<div class="chips scroll">' + Object.keys(N.menus).map(function (k) { return '<button class="chip-btn' + (k === pref ? " on" : "") + '" data-pref="' + esc(k) + '">' + esc(k) + "</button>"; }).join("") + "</div>" +
        '<section class="card water"><span>💧</span><div><b>Sua meta de água</b><p>' + agua + " por dia</p></div></section>" +
        '<h3 class="sec">Exemplo de dia</h3>' + menu.map(function (m) { return '<section class="card meal"><span>' + m.emoji + "</span><div><b>" + esc(m.meal) + "</b><p>" + esc(m.items) + "</p></div></section>"; }).join("") +
        '<h3 class="sec">Regras simples</h3><section class="card"><ul class="steps">' + N.base.map(function (b) { return "<li>" + esc(b) + "</li>"; }).join("") + "</ul></section>" +
        '<p class="small muted">Orientações gerais. Para dietas específicas ou condições de saúde, procure um nutricionista.</p></div>';
      view.querySelectorAll("[data-pref]").forEach(function (b) {
        b.addEventListener("click", function () { S.profile = Object.assign({}, S.profile, { alimentacao: b.dataset.pref }); save(); routes.alimentacao(); });
      });
    },

    bonus: function () {
      view.innerHTML = header("Bônus") + '<div class="pad stack">' + Object.keys(window.BONUS_ROUTINES).map(function (k) {
        var b = window.BONUS_ROUTINES[k];
        return '<a class="card brow" href="#/play/b-' + k + '"><span class="big">' + b.emoji + "</span><div><b>" + esc(b.title) + "</b><p class=\"muted\">" + esc(b.text) + "</p></div><span>▶</span></a>";
      }).join("") + '<a class="card brow" href="#/alimentacao"><span class="big">🥗</span><div><b>Guia alimentar</b><p class="muted">Cardápio de acordo com a sua preferência.</p></div><span>›</span></a>' +
        '<a class="card brow" href="#/progresso"><span class="big">📈</span><div><b>Planilha de evolução</b><p class="muted">Registre seu peso e acompanhe o gráfico.</p></div><span>›</span></a>' +
        '<a class="card brow" href="' + wa() + '" target="_blank" rel="noopener"><span class="big">💬</span><div><b>Suporte</b><p class="muted">Tire suas dúvidas pelo WhatsApp.</p></div><span>›</span></a></div>';
    },

    progresso: function () {
      var W = S.weights.slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; });
      var last = W.length ? W[W.length - 1].kg : null, first = W.length ? W[0].kg : null;
      var meta = S.profile && S.profile.meta;
      var diff = last != null && first != null ? (last - first).toFixed(1) : "0";
      view.innerHTML = header("Progresso") + '<div class="pad stack">' +
        '<div class="stats"><div><b>' + (last != null ? last : "–") + "</b><small>kg atual</small></div><div><b>" + (diff > 0 ? "+" : "") + diff + "</b><small>kg desde o início</small></div><div><b>" + (meta || "–") + "</b><small>kg meta</small></div></div>" +
        '<section class="card">' + weightChart(W, meta) + "</section>" +
        '<form id="wf" class="card row"><input class="field" name="kg" type="number" step="0.1" inputmode="decimal" min="35" max="250" placeholder="Peso de hoje (kg)" required><button class="btn sm" type="submit">Registrar</button></form>' +
        '<div class="stats"><div><b>' + doneCount() + "</b><small>treinos</small></div><div><b>" + streak() + "</b><small>dias seguidos</small></div><div><b>" + totalMinutes() + "</b><small>minutos</small></div></div>" +
        (W.length ? '<h3 class="sec">Histórico</h3><section class="card hist">' + W.slice().reverse().map(function (w) { return "<div><span>" + w.d.split("-").reverse().join("/") + "</span><b>" + w.kg + " kg</b></div>"; }).join("") + "</section>" : "") +
        "</div>";
      document.getElementById("wf").addEventListener("submit", function (e) {
        e.preventDefault();
        var kg = num(new FormData(e.target).get("kg")); if (!kg) return;
        S.weights = S.weights.filter(function (w) { return w.d !== today(); });
        S.weights.push({ d: today(), kg: kg }); save(); routes.progresso();
      });
    },

    perfil: function () {
      var p = S.profile || {};
      view.innerHTML = header("Perfil") + '<div class="pad stack">' +
        '<section class="card me"><div class="avatar lg">' + esc(firstName().charAt(0).toUpperCase()) + "</div><div><b>" + esc(S.name) + '</b><p class="muted">' + esc(S.email) + "</p></div></section>" +
        '<section class="card list">' +
        "<div><span>Intensidade</span><b>" + esc(p.nivel || "Intermediário") + "</b></div>" +
        "<div><span>Áreas de dor</span><b>" + esc((p.dores || []).join(", ") || "Nenhuma") + "</b></div>" +
        "<div><span>Alimentação</span><b>" + esc(p.alimentacao || "Sem restrições") + "</b></div>" +
        '<a href="#/setup">Editar meu plano ›</a></section>' +
        '<section class="card list"><label class="switch"><span>Modo escuro</span><input type="checkbox" id="dark"' + (S.theme === "dark" ? " checked" : "") + "><i></i></label></section>" +
        '<section class="card list"><a href="' + wa() + '" target="_blank" rel="noopener">💬 Falar com o suporte ›</a><a href="#/bonus">🎁 Meus bônus ›</a></section>' +
        '<button class="btn ghost" id="reset">Recomeçar o desafio</button><button class="btn ghost danger" id="out">Sair</button>' +
        '<p class="small muted">Consulte um médico antes de iniciar qualquer atividade física, principalmente se tiver alguma condição de saúde.</p></div>';
      document.getElementById("dark").addEventListener("change", function (e) { S.theme = e.target.checked ? "dark" : "light"; save(); applyTheme(); });
      document.getElementById("reset").addEventListener("click", function () { if (confirm("Apagar o progresso dos 28 dias e começar do Dia 1?")) { S.done = {}; S.start = today(); save(); go("#/"); } });
      document.getElementById("out").addEventListener("click", function () { S.email = ""; save(); go("#/login"); });
    },

    play: function (arg) {
      tabs.hidden = true;
      var seq, title, dayN = null;
      if (String(arg).indexOf("b-") === 0) {
        var b = window.BONUS_ROUTINES[arg.slice(2)]; if (!b) return go("#/");
        title = b.title;
        seq = [];
        b.list.forEach(function (id, i) {
          seq.push({ kind: "work", id: id, set: 1, sets: 1, dur: b.work, phase: "Bônus" });
          if (b.rest && i < b.list.length - 1) seq.push({ kind: "rest", id: id, dur: b.rest, next: b.list[i + 1] });
        });
      } else {
        dayN = Math.max(1, Math.min(28, parseInt(arg, 10) || 1));
        var d = dayInfo(dayN); seq = buildSequence(d); title = "Dia " + dayN;
      }
      startPlayer(seq, title, dayN);
    }
  };

  /* ---------------- player de treino ---------------- */
  function startPlayer(seq, title, dayN) {
    stopPlayer();
    var P = player = { seq: seq, i: 0, left: seq[0].dur, elapsed: 0, paused: false, title: title, dayN: dayN, t: null, wake: null };
    view.innerHTML =
      '<div class="player">' +
      '<header class="top"><a class="icon-btn" href="#/" id="px" aria-label="Sair">‹</a><h1>TREINO</h1><button class="icon-btn" id="pinfo" aria-label="Como fazer">≡</button></header>' +
      '<div class="pmedia" id="pmedia"></div><div class="pbar"><i id="pbar"></i></div>' +
      '<div class="pbody"><small id="plabel">EXERCÍCIO ATUAL</small><h2 id="pname"></h2><p id="pmus" class="muted"></p>' +
      '<div class="ptimes"><div><small>TEMPO TOTAL</small><b id="ptot">00:00</b></div><div class="pcount" id="pcount">00:00</div><div><small>SÉRIE</small><b id="pset">1/1</b></div></div>' +
      '<button class="pplay" id="ppause" aria-label="Pausar">❚❚</button>' +
      '<div class="pnav"><button class="pill" id="pprev">‹ VOLTAR</button><button class="pill" id="pnext">PRÓXIMO ›</button></div></div></div>';
    document.getElementById("ppause").onclick = function () { P.paused = !P.paused; draw(); };
    document.getElementById("pnext").onclick = function () { jump(1); };
    document.getElementById("pprev").onclick = function () { jump(-1); };
    document.getElementById("pinfo").onclick = function () { var it = P.seq[P.i]; go("#/exercicio/" + (it.kind === "rest" ? it.next : it.id)); };
    try { if (navigator.wakeLock) navigator.wakeLock.request("screen").then(function (w) { P.wake = w; }).catch(function () {}); } catch (e) {}
    draw(true);
    P.t = setInterval(function () {
      if (P.paused) return;
      P.left -= 1; P.elapsed += 1;
      if (P.left <= 3 && P.left > 0) beep(660, 0.08);
      if (P.left <= 0) { beep(990, 0.18); jump(1); return; }
      draw();
    }, 1000);
  }
  function jump(delta) {
    var P = player; if (!P) return;
    var ni = P.i + delta;
    if (ni < 0) ni = 0;
    if (ni >= P.seq.length) return finish();
    P.i = ni; P.left = P.seq[ni].dur; draw(true);
  }
  function draw(full) {
    var P = player; if (!P) return;
    var it = P.seq[P.i], ex = EX[it.kind === "rest" ? it.next : it.id];
    var $ = function (id) { return document.getElementById(id); };
    if (!$("pcount")) return;
    if (full) {
      $("pmedia").innerHTML = media(ex, "player-media" + (it.kind === "rest" ? " resting" : ""));
      $("plabel").textContent = it.kind === "rest" ? "DESCANSE · A SEGUIR" : (it.phase || "EXERCÍCIO ATUAL").toUpperCase();
      $("pname").textContent = ex.name;
      $("pmus").textContent = ex.muscles;
      $("pset").textContent = it.kind === "rest" ? "–" : it.set + "/" + it.sets;
      document.querySelector(".player").classList.toggle("is-rest", it.kind === "rest");
      if (navigator.vibrate) navigator.vibrate(80);
    }
    $("pcount").textContent = mmss(P.left);
    $("ptot").textContent = mmss(P.elapsed);
    $("ppause").textContent = P.paused ? "▶" : "❚❚";
    $("ppause").setAttribute("aria-label", P.paused ? "Continuar" : "Pausar");
    $("pbar").style.width = ((P.i + (1 - P.left / it.dur)) / P.seq.length) * 100 + "%";
  }
  function finish() {
    var P = player; stopPlayer();
    if (P.dayN) { S.done[P.dayN] = { date: today(), secs: P.elapsed }; save(); }
    view.innerHTML = '<div class="finish"><div class="confetti">🎉</div><h2>Treino concluído!</h2><p class="muted">' + esc(P.title) + "</p>" +
      '<div class="stats"><div><b>' + mmss(P.elapsed) + "</b><small>tempo</small></div><div><b>" + P.seq.filter(function (x) { return x.kind === "work"; }).length + "</b><small>séries</small></div><div><b>" + streak() + "</b><small>dias seguidos</small></div></div>" +
      (P.dayN && P.dayN < 28 ? '<p>Amanhã: <b>Dia ' + (P.dayN + 1) + " · " + esc(dayInfo(P.dayN + 1).title) + "</b></p>" : "") +
      (P.dayN === 28 ? "<p><b>Você completou o desafio de 28 dias! 🏆</b></p>" : "") +
      '<a class="btn" href="#/progresso">Registrar meu peso</a><a class="link center" href="#/">Voltar ao início</a></div>';
  }
  function stopPlayer() {
    if (player) { clearInterval(player.t); try { player.wake && player.wake.release(); } catch (e) {} }
    player = null;
  }
  var actx;
  function beep(freq, dur) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = freq; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.15, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
      o.start(); o.stop(actx.currentTime + dur);
    } catch (e) {}
  }

  /* ---------------- gráfico de peso ---------------- */
  function weightChart(W, meta) {
    if (W.length < 2) return '<p class="muted center">Registre seu peso ao menos duas vezes para ver o gráfico.</p>';
    var vals = W.map(function (w) { return w.kg; }); if (meta) vals.push(meta);
    var mn = Math.min.apply(null, vals) - 1, mx = Math.max.apply(null, vals) + 1;
    var X = function (i) { return 20 + (i / (W.length - 1)) * 260; }, Y = function (v) { return 10 + (1 - (v - mn) / (mx - mn)) * 110; };
    var d = W.map(function (w, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(w.kg).toFixed(1); }).join(" ");
    return '<svg viewBox="0 0 300 140" class="wchart">' +
      (meta ? '<line x1="20" x2="280" y1="' + Y(meta) + '" y2="' + Y(meta) + '" class="meta"/><text x="280" y="' + (Y(meta) - 4) + '" text-anchor="end" class="lbl">meta ' + meta + "kg</text>" : "") +
      '<path d="' + d + '" class="line"/>' + W.map(function (w, i) { return '<circle cx="' + X(i) + '" cy="' + Y(w.kg) + '" r="3.5" class="dot"/>'; }).join("") +
      '<text x="20" y="136" class="lbl">' + W[0].d.slice(5).split("-").reverse().join("/") + '</text><text x="280" y="136" text-anchor="end" class="lbl">' + W[W.length - 1].d.slice(5).split("-").reverse().join("/") + "</text></svg>";
  }

  /* ---------------- misc ---------------- */
  function wa() { return "https://wa.me/" + C.supportWhatsApp + "?text=" + encodeURIComponent(C.supportMessage); }
  function saud() { var h = new Date().getHours(); return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; }
  var TIPS = [
    "Faça os movimentos devagar: controle vale mais que velocidade.",
    "Dormir 7 a 8 horas ajuda o corpo a se recuperar dos treinos.",
    "Sentiu dor aguda? Pare e use a versão mais fácil do exercício.",
    "Beba um copo de água antes de começar o treino.",
    "Treinar no mesmo horário todo dia ajuda a criar o hábito.",
    "Registre seu peso uma vez por semana, sempre no mesmo horário.",
    "Proteína em todas as refeições ajuda a manter os músculos."
  ];
  function tipOfDay() { return TIPS[new Date().getDate() % TIPS.length]; }

  /* ---------------- roteador ---------------- */
  function route() {
    stopPlayer();
    var h = location.hash.replace(/^#\/?/, ""), parts = h.split("/"), name = parts[0] || "home";
    if (!S.email && name !== "login") return go("#/login");
    if (S.email && !S.profile && name !== "setup" && name !== "login") return go("#/setup");
    var fn = routes[name] || routes.home;
    tabs.hidden = false;
    fn(parts[1]);
    tabs.querySelectorAll("a").forEach(function (a) { a.classList.toggle("on", a.dataset.r === (routes[name] ? name : "home")); });
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  applyTheme();
  route();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () {});
})();
