/* Motor do quiz: lê window.FUNNEL e renderiza etapa por etapa. Sem dependências. */
(function () {
  "use strict";

  var F = window.FUNNEL;
  var STEPS = F.steps;
  var STORE_KEY = "quiz:" + (F.title || "funil");
  var $ = function (s, r) { return (r || document).querySelector(s); };

  var state = load() || { index: 0, history: [], answers: {} };
  var timers = [];

  var el = {
    layers: $("#q-layers"),
    back: $("#q-back"),
    logo: $("#q-logo"),
    progress: $("#q-progress"),
    bar: $("#q-progress-bar")
  };

  // A barra de progresso vai até a primeira página final (oferta).
  var LAST_QUIZ = (function () {
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i].final) return i;
    return STEPS.length;
  })();

  /* ---------- tema e cabeçalho ---------- */
  var t = F.theme || {};
  var root = document.documentElement.style;
  if (t.accent) root.setProperty("--accent", t.accent);
  if (t.heading) root.setProperty("--heading", t.heading);
  if (t.text) root.setProperty("--text", t.text);
  if (t.bg) root.setProperty("--bg", t.bg);
  document.title = F.title || document.title;
  el.logo.innerHTML = '<span class="logo-word">' + esc(F.brand.word) + "</span>" +
    (F.brand.badge ? '<span class="logo-badge">' + esc(F.brand.badge) + "</span>" : "");
  el.back.addEventListener("click", back);

  /* ---------- persistência ---------- */
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && typeof s.index === "number" && s.index < STEPS.length) return s;
    } catch (e) {}
    return null;
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------- utilidades ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function h(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function stepIndex(id) {
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i].id === id) return i;
    return -1;
  }
  function num(v, d) { var n = parseFloat(v); return isNaN(n) ? d : n; }

  /* ---------- valores calculados ---------- */
  var MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  function computed() {
    var a = state.answers;
    var alt = num(a.altura, 175), atual = num(a.pesoatual, 85), meta = num(a.pesodesejado, atual - 6);
    var imc = atual / Math.pow(alt / 100, 2);
    var diff = Math.abs(atual - meta);
    var semanas = Math.max(4, Math.ceil(diff / 0.7)); // ~0,7 kg/semana: ritmo seguro
    var d = new Date(Date.now() + semanas * 7 * 864e5);
    return {
      imc: imc.toFixed(1),
      imcAlto: imc >= 25,
      semanas: semanas,
      datameta: d.getDate() + " de " + MESES[d.getMonth()],
      foco: a._foco || "o seu objetivo"
    };
  }
  function vars() {
    var c = computed(), out = {};
    for (var k in state.answers) {
      var v = state.answers[k];
      out[k] = Array.isArray(v) ? v.join(", ") : v;
    }
    for (var j in c) out[j] = c[j];
    return out;
  }
  function fill(str) {
    if (!str) return "";
    var v = vars();
    return String(str).replace(/\{\{\s*(\w+)\s*\}\}/g, function (_, k) {
      return v[k] != null && v[k] !== "" ? esc(v[k]) : "";
    });
  }
  function visible(layer) {
    if (!layer.showIf) return true;
    var v = vars();
    for (var k in layer.showIf) if (String(v[k]) !== String(layer.showIf[k])) return false;
    return true;
  }

  /* ---------- navegação ---------- */
  function go(idx, push) {
    if (idx < 0 || idx >= STEPS.length) return;
    if (push !== false) state.history.push(state.index);
    state.index = idx;
    save();
    render();
    window.scrollTo(0, 0);
    track("QuizStep", { step: STEPS[idx].id, n: idx + 1 });
  }
  function next() {
    var s = STEPS[state.index];
    var dest = s.next ? stepIndex(s.next) : state.index + 1;
    go(dest);
  }
  function back() {
    if (!state.history.length) return;
    state.index = state.history.pop();
    save();
    render();
  }

  /* ---------- tracking / UTMs ---------- */
  var FORWARD = /^(utm_|fbclid|gclid|src|sck|xcod)/;
  function withParams(url) {
    if (!F.tracking || !F.tracking.forwardParams || !url) return url;
    var cur = new URLSearchParams(location.search), add = [];
    cur.forEach(function (v, k) { if (FORWARD.test(k)) add.push(encodeURIComponent(k) + "=" + encodeURIComponent(v)); });
    if (!add.length) return url;
    return url + (url.indexOf("?") > -1 ? "&" : "?") + add.join("&");
  }
  function track(ev, data) {
    if (window.fbq) {
      if (ev === "InitiateCheckout" || ev === "Lead") window.fbq("track", ev, data || {});
      else window.fbq("trackCustom", ev, data || {});
    }
  }
  (function pixel() {
    var id = F.tracking && F.tracking.metaPixel;
    if (!id) return;
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    window.fbq("init", id);
    window.fbq("track", "PageView");
  })();

  /* ---------- render ---------- */
  function render() {
    timers.forEach(clearInterval);
    timers = [];
    var step = STEPS[state.index];
    var quiz = state.index < LAST_QUIZ;

    el.back.hidden = !state.history.length || step.hideBack || step.final;
    el.progress.hidden = !quiz || state.index === 0;
    el.bar.style.width = Math.round((state.index / LAST_QUIZ) * 100) + "%";

    el.layers.innerHTML = "";
    el.layers.className = "layers step-" + step.id;
    var ctx = { step: step, hasButton: step.layers.some(function (l) { return l.type === "button" && !l.href && !l.hrefFrom; }) };

    step.layers.forEach(function (layer) {
      if (!visible(layer)) return;
      var fn = R[layer.type];
      if (!fn) { console.warn("Bloco desconhecido:", layer.type); return; }
      var node = fn(layer, ctx);
      if (node) {
        node.classList.add("layer", "layer-" + layer.type);
        el.layers.appendChild(node);
      }
    });

    // Botão "próximo" fica fixo no rodapé (como no original)
    var sticky = el.layers.querySelector(".layer-button.is-next");
    if (sticky && !step.final) sticky.classList.add("sticky");
    el.layers.classList.toggle("has-sticky", !!sticky && !step.final);
  }

  function illustration(src, emoji, ratio, extra) {
    var box = h("div", "illu" + (extra ? " " + extra : ""));
    if (ratio) box.style.aspectRatio = ratio;
    if (src) {
      var img = h("img");
      img.src = src; img.alt = ""; img.loading = "lazy"; img.decoding = "async";
      box.appendChild(img);
      box.classList.add("has-img");
    } else {
      box.appendChild(h("span", "illu-emoji", esc(emoji || "🏋️")));
    }
    return box;
  }

  var R = {
    hero: function (l) {
      var e = h("div", "hero");
      e.innerHTML =
        (l.kicker ? '<div class="hero-kicker">— ' + l.kicker + " —</div>" : "") +
        '<div class="hero-title">' + l.title + "</div>" +
        (l.subtitle ? '<div class="hero-sub">' + l.subtitle + "</div>" : "") +
        (l.note ? '<div class="hero-note">' + l.note + "</div>" : "");
      return e;
    },

    image: function (l) {
      return illustration(l.src, l.emoji, l.ratio);
    },

    text: function (l) {
      var e = h("div", "content");
      if (l.title) e.appendChild(h("h2", null, fill(l.title)));
      if (l.text) e.appendChild(h("p", null, fill(l.text)));
      return e;
    },

    small: function (l) { return h("p", "small", fill(l.text)); },

    alert: function (l) {
      var e = h("div", "alert" + (l.tone ? " tone-" + l.tone : "") + (l.icon ? " with-icon" : ""));
      if (l.icon) e.appendChild(h("span", "alert-icon", esc(l.icon)));
      e.appendChild(h("div", "alert-text", fill(l.text)));
      return e;
    },

    spacer: function (l) {
      var e = h("div"); e.style.height = (l.size || 16) + "px"; return e;
    },

    options: function (l, ctx) {
      var wrap = h("div", "opts layout-" + (l.layout || "list"));
      if (l.intro) wrap.appendChild(h("div", "opts-intro", fill(l.intro)));
      var list = h("div", "opts-list");
      var multi = !!l.multiple;
      var cur = state.answers[l.name];
      if (multi && !Array.isArray(cur)) cur = [];

      l.options.forEach(function (o) {
        var value = o.value || o.label;
        var b = h("button", "opt");
        b.type = "button";
        var media = o.src ? '<span class="opt-media"><img src="' + esc(o.src) + '" alt="" loading="lazy"></span>'
          : o.emoji ? '<span class="opt-media emoji">' + esc(o.emoji) + "</span>" : "";
        b.innerHTML = media + '<span class="opt-label">' + fill(o.label) + "</span>" +
          (multi ? '<span class="opt-check" aria-hidden="true"></span>' : '<span class="opt-arrow" aria-hidden="true">→</span>');
        var on = multi ? cur.indexOf(value) > -1 : cur === value;
        if (on) b.classList.add("selected");
        b.setAttribute("aria-pressed", on);

        b.addEventListener("click", function () {
          if (l.exclusiveWith) delete state.answers[l.exclusiveWith];
          clearExclusives(l.name, ctx.step);
          if (multi) {
            var arr = Array.isArray(state.answers[l.name]) ? state.answers[l.name].slice() : [];
            var i = arr.indexOf(value);
            if (i > -1) arr.splice(i, 1); else arr.push(value);
            state.answers[l.name] = arr;
            save();
            render();
            return;
          }
          state.answers[l.name] = value;
          if (o.foco) state.answers._foco = o.foco;
          save();
          b.classList.add("selected");
          // Escolha única: avança sozinho, a menos que a etapa tenha um botão de continuar
          if (!ctx.hasButton) setTimeout(next, 220);
          else render();
        });
        list.appendChild(b);
      });
      wrap.appendChild(list);

      if (l.layout === "side") {
        var row = h("div", "side-row");
        row.appendChild(wrap);
        row.appendChild(illustration(l.sideSrc, l.sideEmoji, null, "side-illu"));
        return row;
      }
      return wrap;
    },

    button: function (l, ctx) {
      var isNext = !l.href && !l.hrefFrom;
      var wrap = h("div", isNext ? "is-next" : "");
      var b = h(isNext ? "button" : "a", "btn" + (l.pulse ? " pulse" : ""), fill(l.label));
      if (isNext) {
        b.type = "button";
        b.addEventListener("click", function () {
          var missing = requiredMissing(ctx.step);
          if (missing) { shake(missing); return; }
          next();
        });
      } else {
        var href = l.href;
        if (l.hrefFrom) href = state.answers["_href_" + l.hrefFrom] || defaultPrice(ctx.step, l.hrefFrom);
        b.href = withParams(href);
        b.addEventListener("click", function () { track("InitiateCheckout"); });
      }
      wrap.appendChild(b);
      return wrap;
    },

    loading: function (l) {
      var e = h("div", "loading");
      e.innerHTML = '<h2 class="content-title">' + fill(l.title) + '</h2><div class="load-track"><div class="load-bar"></div></div><div class="load-pct">0%</div>';
      var bar = $(".load-bar", e), pct = $(".load-pct", e);
      var total = (l.seconds || 4) * 1000, start = Date.now();
      track("Lead");
      timers.push(setInterval(function () {
        var p = Math.min(100, Math.round(((Date.now() - start) / total) * 100));
        bar.style.width = p + "%";
        pct.textContent = p + "%";
        if (p >= 100) { timers.forEach(clearInterval); timers = []; setTimeout(function () { go(state.index + 1, false); }, 300); }
      }, 100));
      return e;
    },

    social: function (l) {
      var e = h("div", "social");
      e.innerHTML = '<div class="laurel">🌿</div><div><div class="social-big">' + esc(l.big) + '</div><div class="social-sub">' + esc(l.sub) + '</div></div><div class="laurel flip">🌿</div>';
      return e;
    },

    height: function (l) { return ruler(l, "altura"); },
    weight: function (l) { return ruler(l, "peso"); },

    curve: function (l) {
      var e = h("div", "card curve");
      e.innerHTML = '<div class="curve-label">' + esc(l.label) + "</div>" +
        '<svg viewBox="0 0 300 140" preserveAspectRatio="none">' +
        '<defs><linearGradient id="cg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#22c55e" stop-opacity=".25"/><stop offset="1" stop-color="#22c55e" stop-opacity="0"/></linearGradient></defs>' +
        '<path d="M10 125 C 90 125, 130 110, 180 50 S 260 25, 290 22 L290 140 L10 140Z" fill="url(#cg)"/>' +
        '<path class="draw" d="M10 125 C 90 125, 130 110, 180 50 S 260 25, 290 22" fill="none" stroke="#22c55e" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M10 127 L200 124" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round"/>' +
        '<text x="12" y="112" class="svg-note">Hoje</text><text x="288" y="14" text-anchor="end" class="svg-note">Com o plano</text>' +
        "</svg>";
      return e;
    },

    chart: function () {
      var a = state.answers, c = computed();
      var atual = num(a.pesoatual, 85), meta = num(a.pesodesejado, atual - 6);
      var pts = [0, 0.35, 0.7, 1].map(function (p) { return atual + (meta - atual) * (1 - Math.pow(1 - p, 1.4)); });
      var max = Math.max(atual, meta), min = Math.min(atual, meta), span = (max - min) || 1;
      var xs = [30, 110, 190, 270], ys = pts.map(function (v) { return 20 + (1 - (v - min) / span) * 100; });
      if (meta > atual) ys = ys.map(function (y) { return y; });
      var path = "M" + xs[0] + " " + ys[0];
      for (var i = 1; i < 4; i++) {
        var cx = (xs[i - 1] + xs[i]) / 2;
        path += " C" + cx + " " + ys[i - 1] + "," + cx + " " + ys[i] + "," + xs[i] + " " + ys[i];
      }
      var labels = ["Hoje", Math.round(c.semanas / 3) + " sem", Math.round((c.semanas * 2) / 3) + " sem", c.datameta];
      var e = h("div", "card chart");
      var svg = '<svg viewBox="0 0 300 160">' +
        '<defs><linearGradient id="lg" x1="0" x2="1"><stop offset="0" stop-color="#ef4444"/><stop offset=".5" stop-color="#f59e0b"/><stop offset="1" stop-color="#22c55e"/></linearGradient></defs>' +
        '<path class="draw" d="' + path + '" fill="none" stroke="url(#lg)" stroke-width="4" stroke-linecap="round"/>';
      xs.forEach(function (x, i) {
        svg += '<line x1="' + x + '" x2="' + x + '" y1="10" y2="130" stroke="#e5e7eb" stroke-dasharray="3 3"/>' +
          '<text x="' + x + '" y="150" text-anchor="middle" class="svg-axis">' + esc(labels[i]) + "</text>";
      });
      svg += '<circle cx="' + xs[0] + '" cy="' + ys[0] + '" r="6" fill="#ef4444" stroke="#fff" stroke-width="2"/>' +
        '<circle cx="' + xs[3] + '" cy="' + ys[3] + '" r="6" fill="#22c55e" stroke="#fff" stroke-width="2"/></svg>';
      e.innerHTML = svg +
        '<div class="tip tip-a" style="left:' + (xs[0] / 3) + "%;top:" + (ys[0] / 1.6) + '%">Você agora<br><b>' + atual + ' kg</b></div>' +
        '<div class="tip tip-b" style="left:' + (xs[3] / 3) + "%;top:" + (ys[3] / 1.6) + '%">Meta<br><b>' + meta + " kg</b></div>";
      return e;
    },

    metric: function (l) {
      var imc = parseFloat(computed().imc);
      // Escala visual de 15 a 40
      var pos = Math.max(2, Math.min(98, ((imc - 15) / 25) * 100));
      var faixa = imc < 18.5 ? "Abaixo do peso" : imc < 25 ? "Normal" : imc < 30 ? "Sobrepeso" : "Obesidade";
      var e = h("div", "card metric");
      e.innerHTML = '<div class="metric-head"><b>' + esc(l.title) + "</b><span>" + esc(l.subtitle) + "</span></div>" +
        '<div class="metric-scale"><div class="metric-tip" style="left:' + pos + '%">Seu IMC: <b>' + imc.toFixed(1) + '</b></div>' +
        '<div class="metric-bar"><span class="metric-dot" style="left:' + pos + '%"></span></div></div>' +
        '<div class="metric-legend"><span>Abaixo do peso</span><span>Normal</span><span>Sobrepeso</span><span>Obesidade</span></div>' +
        '<div class="metric-result">Faixa: <b>' + faixa + "</b></div>";
      return e;
    },

    cards: function (l) {
      var e = h("div", "cards cols-" + (l.cols || 2));
      l.items.forEach(function (it) {
        var c = h("div", "card-item");
        c.appendChild(illustration(it.src, it.emoji, "1/1"));
        c.appendChild(h("div", "card-title", esc(it.title)));
        c.lastChild.style.color = it.color || "";
        c.appendChild(h("div", "card-text", fill(it.text)));
        e.appendChild(c);
      });
      return e;
    },

    checklist: function (l) {
      var e = h("div", "checklist");
      if (l.title) e.appendChild(h("h3", null, fill(l.title)));
      l.items.forEach(function (it) { e.appendChild(h("div", "check-item", "<span>✔</span><div>" + fill(it) + "</div>")); });
      return e;
    },

    timer: function (l) {
      var e = h("div", "timer");
      var key = STORE_KEY + ":timer:" + state.index, end;
      try { end = parseInt(sessionStorage.getItem(key), 10); } catch (x) {}
      if (!end || end < Date.now()) {
        end = Date.now() + (l.seconds || 600) * 1000;
        try { sessionStorage.setItem(key, end); } catch (x) {}
      }
      function tick() {
        var s = Math.max(0, Math.round((end - Date.now()) / 1000));
        e.textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
      }
      tick();
      timers.push(setInterval(tick, 1000));
      return e;
    },

    vagas: function (l) {
      var e = h("div", "vagas");
      var n = l.start;
      function show() { e.innerHTML = esc(l.text).replace("{n}", "<b>" + n + "</b>"); }
      show();
      (l.steps || []).forEach(function (s) {
        var id = setTimeout(function () { n = s.value; show(); e.classList.add("flash"); }, s.after);
        timers.push(id);
      });
      return e;
    },

    video: function (l) {
      var e = h("div", "video");
      if (l.embed) {
        e.innerHTML = '<iframe src="' + esc(l.embed) + '" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>';
      } else if (l.src) {
        e.innerHTML = '<video src="' + esc(l.src) + '" ' + (l.poster ? 'poster="' + esc(l.poster) + '" ' : "") + 'controls playsinline preload="metadata"></video>';
      } else {
        e.innerHTML = '<div class="video-ph"><div class="play">▶</div><div>Coloque aqui o seu vídeo (VSL)<br><small>funnel.js → bloco "video"</small></div></div>';
      }
      return e;
    },

    offer: function (l) {
      var e = h("div", "offer");
      e.innerHTML = '<div class="offer-de">De <s>' + esc(l.de) + '</s> por apenas</div><div class="offer-por">' + esc(l.por) +
        '</div><div class="offer-sub">' + esc(l.sub) + '</div><div class="offer-selo">' + esc(l.selo) + "</div>";
      return e;
    },

    price: function (l, ctx) {
      var key = "_href_" + l.group;
      if (!state.answers[key] && l.selected) state.answers[key] = l.href;
      var on = state.answers[key] === l.href;
      var e = h("button", "price" + (on ? " selected" : "") + (l.featured ? " featured" : ""));
      e.type = "button";
      e.innerHTML = (l.featured ? '<div class="price-flag">' + esc(l.featured) + "</div>" : "") +
        '<div class="price-row"><span class="radio"></span><div class="price-info"><b>' + esc(l.title) +
        "</b><small>De <s>" + esc(l.de) + "</s> por " + esc(l.por) + '</small></div><div class="price-day"><small>apenas</small><b>' +
        esc(l.perDay) + "</b><small>por dia</small></div></div>";
      e.addEventListener("click", function () { state.answers[key] = l.href; save(); render(); });
      return e;
    },

    bonuses: function (l) {
      var e = h("div", "bonuses");
      l.items.forEach(function (it, i) {
        e.appendChild(h("div", "bonus", '<div class="bonus-icon">' + esc(it.icon) + '</div><div><div class="bonus-n">BÔNUS ' + (i + 1) +
          '</div><b>' + esc(it.title) + "</b><p>" + esc(it.text) + "</p></div>"));
      });
      return e;
    },

    guarantee: function (l) {
      return h("div", "guarantee", '<div class="seal">' + l.days + "<small>DIAS</small></div><div><h3>Garantia de " + l.days +
        " dias</h3><p>Se você seguir o plano e não ficar satisfeito, devolvemos 100% do seu dinheiro. Sem perguntas.</p></div>");
    },

    faq: function (l) {
      var e = h("div", "faq");
      l.items.forEach(function (it, i) {
        var d = h("details", null, "<summary>" + esc(it.q) + "</summary><p>" + esc(it.a) + "</p>");
        if (i === 0) d.open = true;
        e.appendChild(d);
      });
      return e;
    },

    quotes: function (l) {
      var e = h("div", "quotes");
      l.items.forEach(function (q) {
        e.appendChild(h("div", "quote", '<div class="stars">' + "★★★★★".slice(0, q.rate || 5) + "</div><p>" + esc(q.text) + "</p><b>" + esc(q.name) + "</b>"));
      });
      return e;
    }
  };

  /* ---------- régua de altura / peso ---------- */
  function ruler(l, kind) {
    var isH = kind === "altura";
    var units = isH ? ["cm", "pol"] : ["kg", "lb"];
    var unitKey = "_unit_" + l.name;
    var unit = state.answers[unitKey] || units[0];
    var base = state.answers[l.name];
    if (base == null) {
      base = l.valueFrom ? num(state.answers[l.valueFrom], 80) + (l.offset || 0) : l.value;
      state.answers[l.name] = base;
    }
    var min = isH ? 130 : 40, max = isH ? 220 : 200;

    var e = h("div", "ruler");
    var tabs = h("div", "unit-tabs");
    units.forEach(function (u) {
      var b = h("button", u === unit ? "on" : "", u);
      b.type = "button";
      b.addEventListener("click", function () { state.answers[unitKey] = u; save(); render(); });
      tabs.appendChild(b);
    });
    e.appendChild(tabs);

    var big = h("div", "ruler-value");
    e.appendChild(big);
    var range = h("input");
    range.type = "range"; range.min = min; range.max = max; range.step = 1; range.value = base;
    range.setAttribute("aria-label", isH ? "Altura" : "Peso");
    e.appendChild(h("div", "ticks"));
    e.appendChild(range);
    e.appendChild(h("div", "ruler-hint", "Arraste para ajustar"));

    function show() {
      var v = Number(range.value);
      var shown;
      if (unit === "pol") { var inch = Math.round(v / 2.54); shown = Math.floor(inch / 12) + "′" + (inch % 12) + "″"; }
      else if (unit === "lb") shown = Math.round(v * 2.2046);
      else shown = v;
      big.innerHTML = shown + "<small>" + (unit === "pol" ? "" : unit) + "</small>";
      range.style.setProperty("--p", ((v - min) / (max - min)) * 100 + "%");
    }
    range.addEventListener("input", function () { state.answers[l.name] = Number(range.value); save(); show(); });
    show();
    return e;
  }

  /* ---------- validação ---------- */
  function clearExclusives(name, step) {
    step.layers.forEach(function (x) { if (x.exclusiveWith === name) delete state.answers[x.name]; });
  }
  function requiredMissing(step) {
    for (var i = 0; i < step.layers.length; i++) {
      var l = step.layers[i];
      if (l.type !== "options" || l.required === false || l.exclusiveWith) continue;
      var v = state.answers[l.name];
      var partner = step.layers.filter(function (x) { return x.exclusiveWith === l.name; })[0];
      var partnerOk = partner && state.answers[partner.name];
      if ((v == null || (Array.isArray(v) && !v.length)) && !partnerOk) return l.name;
    }
    return null;
  }
  function shake() {
    var list = el.layers.querySelector(".opts-list");
    if (!list) return;
    list.classList.remove("shake"); void list.offsetWidth; list.classList.add("shake");
  }
  function defaultPrice(step, group) {
    var p = step.layers.filter(function (x) { return x.type === "price" && x.group === group; });
    var sel = p.filter(function (x) { return x.selected; })[0] || p[0];
    return sel ? sel.href : "#";
  }

  /* ---------- início ---------- */
  // ?step=<id> abre direto numa etapa (útil para testar ou para mandar tráfego direto à oferta)
  var q = new URLSearchParams(location.search).get("step");
  if (q && stepIndex(q) > -1) { state.index = stepIndex(q); state.history = []; }
  if (q === "reset") { state = { index: 0, history: [], answers: {} }; }
  // Retomar o loading recomeça a etapa anterior para não travar
  if (STEPS[state.index].layers.some(function (l) { return l.type === "loading"; }) && !q) state.index = Math.max(0, state.index - 1);
  render();
})();
