/* Живые демо внутри кейсов. Каждое находит свой контейнер по data-demo.
   Данные выдуманные; правила повторяют настоящий код проектов. */
(function () {
  "use strict";
  document.documentElement.classList.remove("no-js");

  var fmt = function (n) {
    // Как в боте: разряды через неразрывный пробел, без копеек у целых
    var s = Math.abs(n) % 1 ? Math.abs(n).toFixed(2).replace(".", ",") : String(Math.round(Math.abs(n)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  };
  function $(root, sel) { return root.querySelector(sel); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function segment(root, onChange) {
    var buttons = root.querySelectorAll(".seg button");
    buttons.forEach(function (b) {
      b.addEventListener("click", function () {
        buttons.forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        onChange(b.dataset.value);
      });
    });
  }

  /* ---------- Разбор сообщений: порт parser.py бота ---------- */
  // В JS \b не понимает кириллицу, поэтому границы слова заданы явно.
  var L = "(?<![а-яёa-z0-9])", R = "(?![а-яёa-z0-9])";
  var K_SUFFIX = new RegExp("(\\d+(?:[.,]\\d+)?)\\s*(?:тыс\\.?|тысяч[аи]?|к)" + R, "gi");
  var CURRENCY = /(?<=\d)\s*(?:₽|руб(?:лей|ля|\.)?|р\.?)(?=\s|$|,)/gi;
  var NUMBER = /[-−+]?\d[\d ]*(?:[.,]\d+)?/g;
  var CASH = new RegExp("(?:" + L + "(?:наличными|наличкой|наличк[аи]|наличные|налом|нал|кэш(?:ем)?)" + R + "|в кармане)", "i");
  var CARD = /(?:на карте|на карту|картой|карта|на сч[её]те|на сч[её]т|безнал(?:ом)?)/i;
  var NOT_AMOUNTS = [
    /(?:стол[а-яё]*|ст\.|№|#)\s*№?\s*\d+/gi,
    /\d{1,2}:\d{2}/g,
    /\d+\s*(?:шт|штук|чел|человек|гост|персон)[а-яё]*/gi,
  ];
  var INCOME = [
    [L + "чаевы[ех]" + R + "|" + L + "чай" + R, "Чаевые"],
    [L + "зп" + R + "|зарплат|аванс|оклад", "Зарплата"],
    [L + "смена" + R + "|подработк|шабашк", "Подработка"],
    ["преми|бонус", "Зарплата"],
  ];
  var EXPENSE = [
    ["продукт|еда|обед|ужин|завтрак|кофе|перекус|столов|магаз|пятероч|магнит|вкусно", "Еда"],
    ["такси|метро|автобус|проезд|бензин|заправк|каршер|самокат", "Транспорт"],
    ["аренда|квартир|коммунал|жкх|свет|электрич", "Жильё"],
    ["кино|бар|клуб|игр|развлеч|концерт", "Развлечения"],
    ["аптек|врач|лекарств|стоматолог", "Здоровье"],
    ["связь|телефон|интернет|подписк|мобильн", "Подписки"],
    ["одежд|обувь|кроссовк|куртк", "Одежда"],
  ];

  function normalize(t) {
    return t.replace(/[  ]/g, " ")
      .replace(K_SUFFIX, function (_, n) { return String(Math.round(parseFloat(n.replace(",", ".")) * 1000)); })
      .replace(CURRENCY, "");
  }
  function classify(text) {
    var lower = normalize(text.toLowerCase());
    if (/^\s*\d[\d ]*(?:[.,]\d{1,2})?\s*$/.test(lower)) return ["income", "Чаевые"];
    for (var i = 0; i < INCOME.length; i++) if (new RegExp(INCOME[i][0], "i").test(lower)) return ["income", INCOME[i][1]];
    for (var j = 0; j < EXPENSE.length; j++) if (new RegExp(EXPENSE[j][0], "i").test(lower)) return ["expense", EXPENSE[j][1]];
    return ["expense", "Прочее"];
  }
  function parse(text) {
    var items = [];
    var parts = text.split(/[;\n]+|(?<!\d),|,(?!\d{1,2}(?:\D|$))/);
    for (var i = 0; i < parts.length; i++) {
      var part = (parts[i] || "").trim();
      if (!part) continue;
      var counted = normalize(part);
      NOT_AMOUNTS.forEach(function (re) { counted = counted.replace(re, " "); });
      var nums = counted.match(NUMBER) || [];
      if (nums.length > 1) return { error: "Не стал записывать: в одной записи две суммы. Раздели их запятой." };
      if (!nums.length) continue;
      var amount = parseFloat(nums[0].replace(/ /g, "").replace(",", "."));
      if (!(amount > 0) || amount > 1e7) continue;
      var kc = classify(part);
      var account = CASH.test(part) ? "cash" : CARD.test(part) ? "card" : (kc[0] === "income" && (kc[1] === "Чаевые" || kc[1] === "Подработка") ? "cash" : "card");
      items.push({ kind: kc[0], category: kc[1], account: account, amount: amount, note: part });
    }
    return { items: items };
  }

  /* ---------- Демо: запись одним сообщением ---------- */
  function chatDemo(root) {
    var log = $(root, ".chat-log"), form = $(root, "form"), input = $(root, "input");
    var entries = [];
    var ACC = { cash: "Наличные", card: "Карта" };
    function today() {
      var inc = 0, sp = 0;
      entries.forEach(function (e) { if (e.dead) return; if (e.kind === "income") inc += e.amount; else sp += e.amount; });
      return "<b>Чистыми за сегодня: " + fmt(inc - sp) + " ₽</b>\nЧаевые до расходов " + fmt(inc) + " − расходы " + fmt(sp);
    }
    function line(e, withNote) {
      return (e.kind === "income" ? "➕ +" : "➖ −") + fmt(e.amount) + " ₽ · " + e.category + " · " + ACC[e.account] + (withNote ? " (" + esc(e.note) + ")" : "");
    }
    function say(text) {
      var me = el("div", "msg me"); me.textContent = text; log.appendChild(me);
      var res = parse(text);
      var bot = el("div", "msg bot");
      if (res.error) bot.textContent = res.error;
      else if (!res.items.length) bot.innerHTML = "Здесь нет суммы. Напиши, например, «чай 500».";
      else {
        var saved = res.items.map(function (it) { entries.push(it); return it; });
        var body = el("div");
        function render() {
          body.innerHTML = saved.map(function (e) { return '<span class="' + (e.dead ? "struck" : "") + '">' + line(e, saved.length === 1) + "</span>"; }).join("\n") + "\n\n" + today();
        }
        render();
        bot.appendChild(body);
        var kb = el("div", "kb");
        if (saved.length === 1) {
          var tog = el("button");
          var setLabel = function () { tog.textContent = "Изменить на " + (saved[0].account === "cash" ? "безналичные" : "наличные"); };
          setLabel();
          tog.type = "button";
          tog.onclick = function () { saved[0].account = saved[0].account === "cash" ? "card" : "cash"; setLabel(); render(); };
          kb.appendChild(tog);
        }
        var undo = el("button", "", "↩️ Отменить"); undo.type = "button";
        undo.onclick = function () { saved.forEach(function (e) { e.dead = true; }); undo.disabled = true; kb.querySelectorAll("button").forEach(function (b) { b.disabled = true; }); render(); };
        kb.appendChild(undo);
        bot.appendChild(kb);
      }
      setTimeout(function () { log.appendChild(bot); log.scrollTop = log.scrollHeight; }, 280);
      log.scrollTop = log.scrollHeight;
    }
    form.addEventListener("submit", function (ev) { ev.preventDefault(); var v = input.value.trim(); if (v) { say(v); input.value = ""; } });
    root.querySelectorAll(".chips button").forEach(function (b) { b.addEventListener("click", function () { say(b.textContent); }); });
    // Первый пример уже отправлен: демо выглядит живым до первого касания
    say("чай 500");
  }

  /* ---------- Демо: фраза о выходных до и после 8 ноября ---------- */
  function wishDemo(root) {
    var log = $(root, ".chat-log"), form = $(root, "form"), input = $(root, "input");
    var mode = "before";
    var ACC = { cash: "Наличные", card: "Карта" };
    var WISH = /выходн|воскрес|суббот|понедельн|вторник|сред[аы]|четверг|пятниц|\d\/\d|пожелан|не могу работать/i;
    var MONTHS = "ноября";
    function reply(text) {
      if (mode === "after" && WISH.test(text)) {
        var dates = (text.match(/\b([12]?\d|3[01])\b(?!\s*\/)(?!\/)/g) || []).filter(function (d) { return !/\d\/\d/.test(text) || text.indexOf(d + "/") === -1; });
        var pattern = (text.match(/\d\/\d/) || [])[0];
        var days = (text.match(/воскресен[а-яё]*|суббот[а-яё]*|понедельник[а-яё]*/gi) || []).map(function (w) { return w.toLowerCase(); });
        if (dates.length && !pattern && !days.length)
          return "График на 16–30 ноября. Записал выходные: " + dates.join(", ") + " " + MONTHS + ".";
        var parts = [];
        if (days.length) parts.push(days.join(", "));
        if (pattern) parts.push("режим " + pattern);
        return "Записал пожелание: " + (parts.join(", ") || "передам менеджеру") + ".\n\nЭто пожелание, а не обязательный выходной: программа постарается его учесть, менеджер увидит его в графике.";
      }
      var res;
      try { res = parse(text); } catch (e) { res = { error: true }; }
      if (res.error) return "Не стал записывать: сумма неоднозначна. Напиши положительную сумму с копейками, например «чай 500,50».";
      if (!res.items.length) return "Здесь нет суммы. Напиши, например, «чай 500».";
      return res.items.map(function (e) {
        return (e.kind === "income" ? "➕ +" : "➖ −") + fmt(e.amount) + " ₽ · " + e.category + " · " + ACC[e.account];
      }).join("\n");
    }
    function say(text) {
      var me = el("div", "msg me"); me.textContent = text; log.appendChild(me);
      var bot = el("div", "msg bot"); bot.textContent = reply(text);
      if (mode === "before" && !/^Записал|^График/.test(bot.textContent) && /₽/.test(bot.textContent)) bot.classList.add("bad-msg");
      log.appendChild(bot);
      log.scrollTop = log.scrollHeight;
    }
    segment(root, function (v) {
      mode = v;
      log.innerHTML = '<div class="msg hint">' + (v === "before" ? "Бот 8 ноября утром: всё с числами — деньги" : "Бот 8 ноября вечером: фраза о выходных не идёт в деньги") + "</div>";
      say("нужны выходные 17, 19");
    });
    form.addEventListener("submit", function (ev) { ev.preventDefault(); var v = input.value.trim(); if (v) { say(v); input.value = ""; } });
    root.querySelectorAll(".chips button").forEach(function (b) { b.addEventListener("click", function () { say(b.textContent); }); });
    log.innerHTML = '<div class="msg hint">Бот 8 ноября утром: всё с числами — деньги</div>';
    say("нужны выходные 17, 19");
  }

  /* ---------- Общее для чатов бота ---------- */
  function botSay(log, text, buttons, delay) {
    var bot = el("div", "msg bot"); bot.textContent = text;
    if (buttons && buttons.length) {
      var kb = el("div", "kb");
      buttons.forEach(function (b) { var x = el("button", "", esc(b[0])); x.type = "button"; x.onclick = function () { b[1](x); }; kb.appendChild(x); });
      bot.appendChild(kb);
    }
    var pending = document.createComment("reply");
    log.appendChild(pending);
    setTimeout(function () {
      if (pending.parentNode === log) { pending.replaceWith(bot); log.scrollTop = log.scrollHeight; }
    }, delay == null ? 300 : delay);
    return bot;
  }
  function meSay(log, text) { var me = el("div", "msg me"); me.textContent = text; log.appendChild(me); log.scrollTop = log.scrollHeight; }

  /* ---------- Демо: выходные одним сообщением (тексты из days_off.py) ---------- */
  function dayoffDemo(root) {
    var log = $(root, ".chat-log"), form = $(root, "form"), input = $(root, "input");
    var START = 16, END = 30, LIMIT = 3;
    var PROMPT = "График на 16–30 ноября. Напиши числа обязательных выходных. Например: 17, 24. Обязательных — 3; если нужно больше, менеджер решит, получится ли учесть эти даты.\nЕсли пожеланий нет, напиши «пожеланий нет».";
    var saved = [];
    function ask(again) { botSay(log, again ? "Напиши числа заново. Например: 17, 24. Обязательных — 3; если нужно больше, менеджер решит, получится ли учесть эти даты." : PROMPT, null, again ? 300 : 0); }
    function answer(text) {
      var t = text.toLowerCase().trim();
      if (/^(нет|пожеланий нет|без выходных|не нужно|не надо|ничего|пропустить)[.!]?$/.test(t)) {
        saved = [];
        root.dispatchEvent(new CustomEvent("dayoff", { detail: [], bubbles: true }));
        return botSay(log, "График на 16–30 ноября. Выходные не выбраны, их расставит программа.", [["Изменить", function () { ask(true); }]]);
      }
      var pattern = (t.match(/\b\d\/\d\b/) || [])[0];
      var nums = (t.replace(/\d\/\d/g, " ").match(/\b\d{1,2}\b/g) || []).map(Number);
      if (!nums.length) {
        if (pattern || /воскрес|суббот|понедельн/.test(t))
          return botSay(log, "Записал пожелание" + (pattern ? ": режим " + pattern : "") + ".\n\nЭто пожелание, а не обязательный выходной: программа постарается его учесть, менеджер увидит его в графике.");
        return botSay(log, "Не понял. Напиши числа выходных, например: 17, 24.");
      }
      var outside = nums.filter(function (n) { return n < START || n > END; });
      if (outside.length) return botSay(log, "График на 16–30 ноября. Числа " + outside.join(", ") + " в него не входят. Пришли числа ещё раз.");
      if (nums.length > 12) return botSay(log, "Больше 12 выходных за один график записать нельзя. Напиши, какие важнее, или договорись с менеджером.");
      saved = nums.filter(function (n, i) { return nums.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
      var over = saved.length > LIMIT ? " Обязательных выходных 3, остальные — по согласованию с менеджером: он увидит всю просьбу в графике." : "";
      botSay(log, "График на 16–30 ноября. Записал выходные: " + saved.join(", ") + " ноября." + over, [["Изменить", function (b) { b.disabled = true; ask(true); }]]);
      root.dispatchEvent(new CustomEvent("dayoff", { detail: saved.slice(), bubbles: true }));
    }
    function say(text) { meSay(log, text); answer(text); }
    form.addEventListener("submit", function (ev) { ev.preventDefault(); var v = input.value.trim(); if (v) { say(v); input.value = ""; } });
    root.querySelectorAll(".chips button").forEach(function (b) { b.addEventListener("click", function () { say(b.textContent); }); });
    ask(false);
  }

  /* ---------- Демо: публикация (тексты из roster_api.py и jobs.py) ---------- */
  function publishDemo(root) {
    var log = $(root, ".chat-log"), pub = $(root, ".pub-go"), chg = $(root, ".pub-change"), cal = $(root, ".pub-cal"), state = $(root, ".pub-state");
    var SHIFTS = [["вт", 17, 11], ["ср", 18, 12], ["сб", 21, 11], ["вс", 22, 12], ["ср", 25, 10], ["чт", 26, 12], ["вс", 29, 11], ["пн", 30, 12]];
    var first = (new Date(2026, 10, 1).getDay() + 6) % 7;
    function drawCal(list, changed) {
      var html = ["пн","вт","ср","чт","пт","сб","вс"].map(function (d) { return '<span class="wd">' + d + "</span>"; }).join("");
      for (var i = 0; i < first; i++) html += "<span></span>";
      for (var d = 1; d <= 30; d++) {
        var on = list.some(function (x) { return x[1] === d; });
        html += '<span class="d' + (on ? " on" : "") + (d === 16 ? " today" : "") + (changed && changed.indexOf(d) >= 0 ? " ch" : "") + '">' + d + "</span>";
      }
      cal.innerHTML = html;
    }
    function lines(list) { return list.map(function (x) { return x[0] + " " + x[1] + " — с " + x[2]; }).join("\n"); }
    drawCal([]);
    log.innerHTML = '<div class="msg hint">Чат с ботом у Вики. Сообщение придёт, когда менеджер нажмёт «Опубликовать»</div>';
    pub.onclick = function () {
      pub.disabled = true; state.textContent = "Опубликовано · 11 человек получат смены";
      botSay(log, "Опубликован график на 16–30 ноября.\n\nТвои смены:\n" + lines(SHIFTS), null, 500);
      setTimeout(function () { drawCal(SHIFTS); }, 900);
      setTimeout(function () { var t = el("div", "msg hint", "16 ноября, 19:00"); log.appendChild(t); botSay(log, "Завтра у тебя смена с 11:00. Хорошего вечера!", null, 200); }, 2200);
      setTimeout(function () { chg.disabled = false; }, 2600);
    };
    chg.onclick = function () {
      chg.disabled = true;
      var next = SHIFTS.map(function (x) { return x[1] === 21 ? ["пт", 20, 12] : x; });
      state.textContent = "Смена Вики 21 → 20 ноября · напишем только ей";
      botSay(log, "В графике на 16–30 ноября изменились твои смены.\n\nТвои смены:\n" + lines(next), null, 500);
      setTimeout(function () { drawCal(next, [20]); }, 900);
    };
  }

  /* ---------- Демо: ручной график и черновик программы ---------- */
  function compareDemo(root) {
    var rows = root.querySelectorAll(".cmp-row"), box = $(root, ".cmp");
    segment(root, function (v) { box.dataset.show = v; });
    box.dataset.show = "both";
    if (!("IntersectionObserver" in window)) box.classList.add("drawn");
    else { var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { box.classList.add("drawn"); io.disconnect(); } }); }, { threshold: .4 }); io.observe(box); }
    rows.forEach(function (r) {
      var lo = +r.dataset.min, hi = +r.dataset.max;
      r.querySelectorAll(".bar").forEach(function (b) {
        var a = +b.dataset.a, z = +b.dataset.b;
        b.style.setProperty("--l", ((a - lo) / (hi - lo) * 100) + "%");
        b.style.setProperty("--w", Math.max(1.2, (z - a) / (hi - lo) * 100) + "%");
      });
    });
  }

  /* ---------- Демо: три версии приветствия (тексты из истории ux_chat.py) ---------- */
  function onboardDemo(root) {
    var log = $(root, ".chat-log");
    var TIP = "Напиши свою сумму, например: чай 1500. Запись появится в статистике.";
    var SKIP = "Хорошо. Просто присылай записи, когда понадобятся.";
    var V = {
      sep: { text: "Привет, Вика! Спасибо, что присоединился к тестированию — ты крутой 💛\n\nВместе делаем суперполезного бота для смен: он считает чаевые, вычитает расходы и помогает следить за продажами.\n\nНапиши «чай 500» или пришли фото отчёта. Если что-то неудобно или непонятно, расскажи администратору — твоя обратная связь поможет сделать бота лучше.",
             second: "Здесь можно считать, сколько ты реально зарабатываешь на сменах.\n\nЗапишем чаевые? Отправь, например: чай 1500. Укажи свою сумму — это будет настоящая запись.", buttons: [["Пропустить", SKIP]] },
      oct: { text: "Привет, Вика! Спасибо, что тестируешь бота вместе с нами 💛", second: "Твои смены — в одном месте\n\n💸 Чаевые и расходы → сколько осталось чистыми\n🗓 График → напоминание накануне\n📊 Статистика → итоги по неделям и месяцам\n\nС чего начнём? Можно сразу написать боту — это будет настоящая запись.",
             buttons: [["💸 Записать чаевые", TIP], ["🗓 Как добавить график", "Пришли фото графика. Я помогу выбрать твою строку и покажу смены перед сохранением."], ["Не сейчас", SKIP]] },
      oct7: { text: "Привет, Вика! 💛\n\nМожно сразу записать чаевые: пришли сумму, например чай 1500. Если хочешь начать с графика, пришли его фото." },
      now: { text: "Привет, Вика! Здесь можно записывать пожелания к графику, чаевые и расходы.\n\nГрафик составляет менеджер. После публикации он появится в разделе «График». Чаевые и календарь — в «Статистике»." },
    };
    function show(k) {
      var v = V[k]; log.innerHTML = "";
      meSay(log, "/start");
      var kb = (v.buttons || []).map(function (b) { return [b[0], function (btn) {
        btn.parentNode.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
        meSay(log, b[0]); botSay(log, b[1]); }]; });
      var goals = { sep: "Первый шаг — попробовать записать чаевые.", oct: "Можно выбрать чаевые или график.", oct7: "Начать можно с суммы или фото графика.", now: "Бот объясняет, где искать опубликованные смены." };
      $(root, ".onboard-goal").textContent = goals[k];
      if (v.second) botSay(log, v.text, null, 0);
      botSay(log, v.second || v.text, kb, 0);
    }
    segment(root, show); show("now");
  }

  /* ---------- Демо: подключение календаря — пять шагов и одна кнопка ---------- */
  function stepsDemo(root) {
    var stage = $(root, ".steps-stage"), count = $(root, ".steps-count");
    var OLD = [
      ["Мини-приложение", "Кнопка под календарём", "Календарь смен"],
      ["Календарь смен", "Ещё одна кнопка", "Подключить"],
      ["Браузер", "Инструкция, как подписаться", "Дальше"],
      ["Инструкция", "Ссылка в тексте", "Открыть ссылку"],
      ["Календарь", "Добавить события?", "Добавить"],
    ];
    var NEW = [["Мини-приложение", "Кнопка под календарём", "Подключить iPhone"], ["Календарь", "Подписаться на смены?", "Подписаться"]];
    var mode = "old", i = 0;
    function draw() {
      var list = mode === "old" ? OLD : NEW;
      if (i >= list.length) {
        stage.innerHTML = '<div class="st-done">✓ Смены в «Календаре»</div><button type="button" class="st-again">Ещё раз</button>';
        stage.querySelector(".st-again").onclick = function () { i = 0; draw(); };
        count.textContent = mode === "old" ? "5 шагов" : "2 шага";
        return;
      }
      var s = list[i];
      stage.innerHTML = '<div class="st-title">' + esc(s[0]) + '</div><div class="st-text">' + esc(s[1]) + '</div><button type="button" class="st-btn">' + esc(s[2]) + "</button>";
      stage.querySelector(".st-btn").onclick = function () { i++; draw(); };
      count.textContent = "шаг " + (i + 1) + " из " + list.length;
    }
    segment(root, function (v) { mode = v; i = 0; draw(); }); draw();
  }

  /* ---------- Демо: нейросеть читает отчёт (данные выдуманные) ---------- */
  function photoDemo(root) {
    var btn = $(root, ".ph-go"), out = $(root, ".ph-out"), rows = root.querySelectorAll(".ph-table tbody tr");
    var read = false;
    btn.onclick = function () {
      read = !read;
      rows.forEach(function (r) { r.classList.remove("hl-name", "hl-num"); });
      if (read) {
        rows[2].classList.add("hl-name"); rows[3].classList.add("hl-num");
        out.innerHTML = '<div class="msg bot">Нашёл тебя в отчёте:\nВика · вино 14 · коктейли 9 · открытки 2\n\nВсё верно?</div><p>Имя Вики взято из третьей строки, а показатели Гоши — из четвёртой.</p>';
        btn.textContent = "Сбросить";
      } else { out.innerHTML = ""; btn.textContent = "Прочитать фото"; }
    };
  }

  /* ---------- «Мацца»: сомнения покупателя (тексты из src/content/brand.ts) ---------- */
  function objectionsDemo(root) {
    var box = $(root, ".obj");
    root.querySelectorAll(".obj-q").forEach(function (q) {
      q.addEventListener("click", function () {
        var item = q.parentNode, open = item.classList.toggle("open");
        q.setAttribute("aria-expanded", open ? "true" : "false");
      });
    });
    segment(root, function (v) { box.dataset.mode = v; });
  }

  /* ---------- Кофейня: история коммитов сайта (git log репозитория) ---------- */
  function gitlogDemo(root) {
    var LOG = [["19.11","09:23","first"],["19.11","09:27","build push"],["19.11","09:54","public"],["19.11","09:56","ordermodal",1],["19.11","10:00","ordermodal",1],["19.11","10:02","ordermodal",1],
      ["19.11","11:45","images 1",1],["19.11","11:51","images 1",1],["19.11","11:52","images 1",1],["19.11","14:11","drip commit",1],["19.11","14:11","drip commit",1],["19.11","14:14","drip coffee commit"],
      ["19.11","16:24","video stuff"],["19.11","16:59","css changes"],["19.11","17:56","may be broken",1],["19.11","17:57","may be broken",1],["19.11","18:10","image"],["19.11","18:26","image"],
      ["19.11","20:00","upload a new video"],["19.11","20:11","without audio",1],["19.11","20:32","without audio",1],["19.11","20:50","[про iPhone, нецензурно — скрыто]"],
      ["20.11","13:10","some things changed"],["20.11","14:17","some stuff comin"],["20.11","14:25","some stuff comin"],
      ["21.11","20:07","vite changes",1],["21.11","20:20","vite changes",1],["21.11","20:29","vite changes",1],["21.11","21:38","vite changes",1],["21.11","22:02","vite changes",1],["21.11","22:05","vite changes",1],
      ["18.12","12:15","replace wrong files",1],["18.12","12:23","new goods"],["18.12","17:16","advent"],["18.12","17:50","ordermodal",1],["18.12","18:00","ordermodal",1],["18.12","18:12","yandex"],["19.12","12:18","lasr changes"]];
    var list = $(root, ".gl-list"), sum = $(root, ".gl-sum");
    list.innerHTML = LOG.map(function (c, i) {
      var day = i === 0 || LOG[i - 1][0] !== c[0] ? '<li class="gl-day">' + c[0] + "</li>" : "";
      return day + '<li class="' + (c[3] ? "gl-fix" : "") + '"><span>' + c[1] + "</span>" + esc(c[2]) + "</li>";
    }).join("");
    function show(v) {
      root.querySelector(".gl").dataset.mode = v;
      var fixes = LOG.filter(function (c) { return c[3]; }).length;
      var word = function (n) { return n % 10 === 1 && n % 100 !== 11 ? "коммит" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "коммита" : "коммитов"; };
      sum.textContent = v === "fix" ? fixes + " " + word(fixes) + " — повторы той же правки и исправления" : LOG.length + " " + word(LOG.length) + ", " + LOG.filter(function (c) { return c[0] === "19.11"; }).length + " — за первый день";
    }
    segment(root, show); show("all");
  }

  /* ---------- Редакция: пост в канале, две версии одного выпуска ---------- */
  var HARLEM = {
    v1: { n: 8, caption: "Летом 1958 года журнал Esquire готовил номер о джазе, и снимок поручили Арту Кейну, арт-директору, который ни разу не снимал профессионально. Студии у него не было, и он позвал музыкантов прямо на улицу в Гарлеме. По другой версии, идею придумал редактор журнала Роберт Бентон.\n\n12 августа в десять утра, когда джазмены обычно спят, к дому 17 на 126-й улице пришли 57 музыкантов. Каунт Бейси устал стоять и сел на бордюр, за ним уселась дюжина соседских мальчишек. Телониус Монк опоздал и пришёл в светлом пиджаке, чтобы его было видно.\n\nСаксофонисту Бенни Голсону было 29, его никто не знал, и среди кумиров он думал: «Что я здесь делаю?» Через два месяца он записал с Артом Блейки «Moanin'». Снимок вышел разворотом январского Esquire 1959 года." },
    v2: { n: 9, caption: "Летом 1958 года журнал Esquire готовил номер о джазе и поручил снимок Арту Кейну, арт-директору без студии и без единой профессиональной съёмки. Собрать музыкантов на гарлемской улице придумал то ли сам Кейн, то ли редактор журнала Роберт Бентон.\n\n12 августа, в десять утра, в час, когда приличные джазмены ещё спят, к дому 17 на 126-й улице пришли 57 музыкантов. Руководитель оркестра Каунт Бейси устал стоять и сел на бордюр, за ним уселась дюжина соседских мальчишек. Пианист Телониус Монк опоздал и нарядился в светлый пиджак: хотел быть звездой.\n\nСаксофонисту Бенни Голсону было 29, и, глядя на кумиров, он думал: «Что я здесь делаю?» Через два месяца он записал с Артом Блейки «Moanin'». Журнал со снимком он, впрочем, выбросил." }
  };
  function diffWords(a, b) {
    var A = a.split(/(\s+)/), B = b.split(/(\s+)/), n = A.length, m = B.length, L = [];
    for (var i = 0; i <= n; i++) { L.push(new Array(m + 1).fill(0)); }
    for (i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    var out = [], x = 0, y = 0;
    while (y < m) {
      if (x < n && A[x] === B[y]) { out.push(esc(B[y])); x++; y++; }
      else if (x < n && L[x + 1][y] >= L[x][y + 1]) x++;
      else { out.push(/^\s+$/.test(B[y]) ? B[y] : "<mark>" + esc(B[y]) + "</mark>"); y++; }
    }
    return out.join("").replace(/<\/mark>([ ]+)<mark>/g, "$1");
  }
  function albumDemo(root) {
    var strip = $(root, ".tg-strip"), cap = $(root, ".tg-caption"), count = $(root, ".tg-count");
    function show(v) {
      var d = HARLEM[v], html = "";
      for (var i = 1; i <= d.n; i++) html += '<img src="img/harlem/' + v + "-" + i + '.jpg" alt="Карточка ' + i + '" loading="lazy">';
      strip.innerHTML = html; strip.scrollLeft = 0;
      cap.innerHTML = v === "v2" && root.dataset.diff ? diffWords(HARLEM.v1.caption, d.caption) : esc(d.caption);
      count.textContent = d.n + " карточек · листай вбок";
    }
    segment(root, show); show(root.querySelector('.seg button[aria-pressed="true"]').dataset.value);
  }

  /* ---------- Редакция: любой выпуск и его версии (data-versions: {"ключ": [папка, число карточек]}) ---------- */
  var ED_CAPTIONS = {
    zod3: "В 1945 году пианистка Мэри Лу Уильямс стала играть в своей передаче на нью-йоркском радио WNEW новую сюиту, по одному знаку зодиака в неделю. Для пьес из Zodiac Suite она брала за образец людей, которых знала. У «Овна» было два прототипа, певица Билли Холидей и саксофонист Бен Уэбстер. На пластинке эту пьесу Уильямс сыграла вдвоём с контрабасистом.\n\nОдним из её Тельцов был Дюк Эллингтон, руководитель джазового оркестра. В пояснениях к сюите Уильямс писала, что хотела передать упрямство Тельца и поэтому закончила пьесу той же темой, с которой начала.\n\nСлушать альбом → Apple Music · Spotify\nФото: Уильям П. Готтлиб · Библиотека Конгресса США"
  };
  function issueDemo(root) {
    var V = JSON.parse(root.dataset.versions), strip = $(root, ".tg-strip"), cap = $(root, ".tg-caption"), count = $(root, ".tg-count");
    function show(k) {
      var v = V[k], html = "";
      for (var i = 1; i <= v[1]; i++) html += '<img src="img/' + v[0] + "-" + i + '.jpg" alt="Карточка ' + i + '"' + (i > 1 ? ' loading="lazy"' : "") + ">";
      strip.innerHTML = html; strip.scrollLeft = 0;
      if (cap) cap.textContent = ED_CAPTIONS[k] || "";
      if (count) count.textContent = v[1] + " " + (v[1] < 5 ? "карточки" : "карточек") + " · листай вбок";
    }
    var first = root.querySelector('.seg button[aria-pressed="true"]');
    if (first) segment(root, show);
    show(first ? first.dataset.value : Object.keys(V)[0]);
  }

  /* ---------- Редакция: согласование в личном чате (тексты из newsroom/telegram/bot.py) ---------- */
  function approveDemo(root) {
    var log = $(root, ".chat-log");
    function lock(b) { b.parentNode.querySelectorAll("button").forEach(function (x) { x.disabled = true; }); meSay(log, b.textContent); }
    function start() {
      log.innerHTML = "";
      var album = el("div", "msg bot tg-album");
      album.innerHTML = [1, 2, 3, 4].map(function (i) { return '<img src="img/news/zod3-' + i + '.jpg" alt="">'; }).join("") + '<span class="tg-more">+2</span>';
      log.appendChild(album);
      botSay(log, "Источники\n• NPR Music / WBGO — Zodiac Killers: Star Signs In Jazz\n• Smithsonian Folkways Recordings — Zodiac Suite\n\nФото: Уильям П. Готтлиб · Библиотека Конгресса США", null, 200);
      botSay(log, ED_CAPTIONS.zod3.split("\n\n")[0] + " …", [
        ["Согласовать и опубликовать сейчас", function (b) { lock(b); botSay(log, "Опубликовать в канал сейчас? Это увидят подписчики.", [["Да, опубликовать сейчас", function (x) { lock(x); botSay(log, "Здесь бот публикует выпуск. В демо в канал ничего не уходит."); }], ["Отмена", function (x) { lock(x); botSay(log, "Публикация отменена. Пакет не согласован."); }]]); }],
        ["Согласовать и запланировать", function (b) { lock(b); botSay(log, "Пакет согласован. В очереди на 18:00."); }],
        ["Править подпись", function (b) { lock(b); botSay(log, "Пришлите подпись целиком, как она должна выйти. Ссылку «Слушать» и фотокредит бот добавит сам."); }],
        ["На доработку", function (b) { lock(b); botSay(log, "Напишите замечания ко всему пакету: тексту, фактам или оформлению."); }],
        ["Отклонить", function (b) { lock(b); botSay(log, "Пакет отклонён. Решение сохранено."); }]
      ], 500);
    }
    $(root, ".again").onclick = start;
    start();
  }

  /* ---------- Редакция: двадцать шесть версий ---------- */
  function versionsDemo(root) {
    var box = $(root, ".vers"), n = 26, html = "";
    for (var i = 0; i < n; i++) html += '<i style="transition-delay:' + (i * 45) + 'ms"></i>';
    box.innerHTML = html;
    if (!("IntersectionObserver" in window)) { box.classList.add("on"); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { box.classList.add("on"); io.disconnect(); } }); }, { threshold: .5 });
    io.observe(box);
  }

  /* ---------- Кофейня: ценник с расстояния ---------- */
  function tagDemo(root) {
    var range = $(root, "input[type=range]"), tags = root.querySelectorAll(".tag-card"), label = $(root, ".tag-dist");
    function draw() {
      var d = +range.value;                       // метры до витрины
      var k = Math.max(.22, 1 / d);
      tags.forEach(function (t) { t.style.transform = "scale(" + k + ")"; t.style.filter = "blur(" + Math.max(0, (d - 1) * .35) + "px)"; });
      label.textContent = d.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + " м до витрины";
    }
    range.addEventListener("input", draw); draw();
  }

  /* ---------- Один процесс с двух сторон: выходные → черновик менеджера → смены ---------- */
  function flowDemo(root) {
    var G = window.ScheduleGrid;
    if (!G) return;
    var NAMES = ["Аня", "Боря", "Вика", "Гоша", "Даша", "Ева", "Женя", "Зоя", "Ира", "Костя", "Лёва"], ME = 2;
    var DAYS = []; for (var d = 16; d <= 30; d++) DAYS.push("2026-11-" + d);
    var WEEK = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
    var grid = $(root, ".flow-grid"), note = $(root, ".flow-note"), pub = $(root, ".flow-pub"), log = $(root, ".flow-chat .chat-log"), detail = $(root, ".flow-detail");
    var people, published = null;
    var need = function (iso) { var wd = new Date(iso + "T12:00:00").getDay(); return wd === 0 || wd === 5 || wd === 6 ? 6 : 5; };
    function build() {
      people = NAMES.map(function (n, i) { return { name: n, me: i === ME, cells: {}, off: [], asked: [] }; });
      people[0].off = ["2026-11-18", "2026-11-19"]; people[5].off = ["2026-11-16", "2026-11-17"];
      DAYS.forEach(function (iso, k) {
        var starts = need(iso) === 6 ? ["10", "10", "11", "12", "12", "14"] : ["10", "11", "12", "12", "14"];
        var free = people.map(function (p, i) { return { p: p, i: i, w: ((k + i + 1) % 4) < 2 }; })
          .filter(function (x) { return x.p.off.indexOf(iso) < 0; })
          .sort(function (a, b) { return (b.w - a.w) || ((a.i * 7 + k) % 11 - (b.i * 7 + k) % 11); })
          .slice(0, need(iso));
        free.forEach(function (x, j) { x.p.cells[iso] = starts[j]; });
      });
      published = null; draw();
      log.replaceChildren();
      pub.textContent = "Опубликовать"; pub.disabled = false;
    }
    function draw() {
      grid.innerHTML = G.table({ days: DAYS, people: people, today: null, need: need, near: false, weekGap: true, edit: false });
      var bad = DAYS.filter(function (iso) { return people.filter(function (p) { return G.works(G.parse(p.cells[iso])); }).length !== need(iso); }).length;
      note.textContent = bad ? "Не хватает или лишние люди в " + bad + " " + (bad === 1 ? "дне" : "днях") + " — красное внизу" : "Во всех днях столько людей, сколько нужно";
    }
    function mineList() {
      return DAYS.filter(function (iso) { return G.works(G.parse(people[ME].cells[iso])); }).map(function (iso) {
        var dt = new Date(iso + "T12:00:00"); return WEEK[dt.getDay()] + " " + dt.getDate() + " — с " + people[ME].cells[iso];
      });
    }
    grid.addEventListener("click", function (e) {
      var c = e.target.closest("td.sg-c"); if (!c) return;
      var p = people[+c.dataset.r], iso = c.dataset.day;
      if (G.works(G.parse(p.cells[iso]))) { delete p.cells[iso]; detail.textContent = p.name + " · " + G.dayName(iso) + " · снята со смены"; }
      else { p.cells[iso] = "12"; detail.textContent = p.name + " · " + G.dayName(iso) + " · поставлена с 12" + (p.off.indexOf(iso) >= 0 ? " вместо выходного" : ""); }
      draw(); if (published !== null) pub.disabled = false;
    });
    pub.addEventListener("click", function () {
      $(root, ".vika-result").hidden = false;
      var now = mineList().join("\n");
      if (published === null) botSay(log, "Опубликован график на 16–30 ноября.\n\nТвои смены:\n" + now, null, 400);
      else if (published !== now) botSay(log, "В графике на 16–30 ноября изменились твои смены.\n\nТвои смены:\n" + now, null, 400);
      else { var h = el("div", "msg hint", "Опубликовано снова. Смены Вики не изменились — ей бот не пишет"); log.appendChild(h); log.scrollTop = log.scrollHeight; }
      $(root, ".vika-result h3").scrollIntoView({ block: "nearest" });
      published = now; pub.textContent = "Опубликовать изменения"; pub.disabled = true;
    });
    var picker = $(root, ".vika-days"), selected = new Set();
    DAYS.forEach(function (iso) {
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = Number(iso.slice(-2));
      button.setAttribute("aria-label", G.dayName(iso));
      button.setAttribute("aria-pressed", "false");
      picker.appendChild(button);
      button.onclick = function () {
        var picking = !selected.has(iso);
        if (picking) selected.add(iso); else selected.delete(iso);
        button.setAttribute("aria-pressed", String(picking));
        people[ME].off = Array.from(selected);
        if (picking) delete people[ME].cells[iso];
        draw();
        pub.disabled = false;
        detail.textContent = "";
        $(root, ".vika-status").textContent = selected.size
          ? "Вика попросила выходные на " + Array.from(selected).sort().map(function (d) { return Number(d.slice(-2)); }).join(", ") + " ноября."
          : "У Вики нет пожеланий о выходных.";
      };
    });
    grid.addEventListener("keydown", function (event) {
      if (event.target.matches("td.sg-c") && ["Enter", " "].includes(event.key)) {
        event.preventDefault();
        var cell = event.target;
        cell.click();
        grid.querySelector('[data-r="' + cell.dataset.r + '"][data-day="' + cell.dataset.day + '"]').focus();
      }
    });
    build();
  }

  /* ---------- Демо: смена после полуночи ---------- */
  function nightDemo(root) {
    // Одна смена 12 сентября, 22:00–01:30. Время записи — по Москве.
    var rows = [["12.09", "22:10", 500], ["12.09", "23:40", 1000], ["13.09", "00:30", 700], ["13.09", "01:20", 300]];
    var out = $(root, ".demo-out");
    function draw(start) {
      var days = {};
      rows.forEach(function (r) {
        var h = parseInt(r[1], 10);
        var d = start === 6 && h < 6 ? "12.09" : r[0];
        (days[d] = days[d] || []).push(r);
      });
      var keys = Object.keys(days).sort();
      var total = rows.reduce(function (s, r) { return s + r[2]; }, 0);
      var html = '<div class="night"><div class="night-col"><h4>Записи по дням</h4>';
      keys.forEach(function (k) {
        var sum = days[k].reduce(function (s, r) { return s + r[2]; }, 0);
        html += '<div class="day"><div class="day-head"><span>' + k + '</span><span class="mono">' + fmt(sum) + " ₽</span></div><ul>" +
          days[k].map(function (r) { return "<li><span>" + r[0] + " " + r[1] + '</span><span class="mono">+' + fmt(r[2]) + "</span></li>"; }).join("") + "</ul></div>";
      });
      var shifts = keys.length, cls = shifts > 1 ? "mono bad" : "mono";
      html += '</div><div class="night-col"><h4>Статистика месяца</h4>' +
        '<div class="stat"><span>Смен</span><span class="' + cls + '">' + shifts + "</span></div>" +
        '<div class="stat"><span>Средний чай за смену</span><span class="' + cls + '">' + fmt(total / shifts) + " ₽</span></div>" +
        '<div class="stat"><span>«За сегодня» в 00:30</span><span class="' + cls + '">' + (start === 6 ? "1 500 → 2 200" : "0 → 700") + " ₽</span></div>" +
        "</div></div>";
      out.innerHTML = html;
    }
    segment(root, function (v) { draw(+v); });
    draw(0);
  }

  /* ---------- Демо: колонка сумм ---------- */
  function sumsDemo(root) {
    var box = $(root, ".sums");
    segment(root, function (v) { box.className = "sums " + v; });
  }

  /* ---------- Демо: сколько прокрутки до товара ---------- */
  function scrollDemo(root) {
    var view = $(root, ".scroller-view"), status = $(root, ".scroller-status");
    var sets = JSON.parse(root.dataset.sets);
    var current;
    function show(key) {
      current = sets[key];
      view.innerHTML = current.frames.map(function (src, i) {
        return '<img src="' + src + '" alt="' + esc(current.alts[i] || "") + '" width="960" height="600" decoding="async">';
      }).join("");
      view.scrollTop = 0;
      update();
    }
    function update() {
      var h = view.clientHeight || 1;
      var screen = Math.min(current.frames.length, Math.floor((view.scrollTop + h * 0.5) / (view.scrollHeight / current.frames.length)) + 1);
      var found = screen >= current.productAt;
      status.innerHTML = '<span class="mono">Экран ' + screen + " из " + current.frames.length + "</span>" +
        (found ? '<span class="found">Ассортимент на экране ' + current.productAt + "</span>"
               : '<span class="wait">Товара пока нет · ещё ' + (current.productAt - screen) + " " + plural(current.productAt - screen) + "</span>");
    }
    function plural(n) { return n % 10 === 1 && n % 100 !== 11 ? "экран" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "экрана" : "экранов"; }
    view.addEventListener("scroll", update, { passive: true });
    // Кадры второй версии грузим заранее, чтобы переключение не показывало пустое окно
    Object.keys(sets).forEach(function (k) { sets[k].frames.forEach(function (src) { var i = new Image(); i.src = src; }); });
    segment(root, show);
    show("before");
  }

  /* ---------- Демо: мощности смены ---------- */
  function capDemo(root) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        root.querySelectorAll(".cap-bar i").forEach(function (i) { i.style.width = i.dataset.w; });
        io.disconnect();
      });
    }, { threshold: 0.4 });
    io.observe(root);
  }

  /* ---------- Демо: карточка зерна (по BeansCard.tsx) ---------- */
  function coffeeDemo(root) {
    var qty = 0, grind = "Зерно";
    var foot = $(root, ".cf-action"), badge = $(root, ".cf-cart b"), toast = $(root, ".cf-toast");
    root.querySelectorAll(".cf-grind button").forEach(function (b) {
      b.addEventListener("click", function () {
        root.querySelectorAll(".cf-grind button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        grind = b.textContent;
      });
    });
    function draw() {
      foot.innerHTML = qty === 0
        ? '<button class="cf-add" type="button" aria-label="Добавить в корзину">+</button>'
        : '<span class="cf-step"><button type="button" aria-label="Убрать одну пачку">−</button><span>' + qty + '</span><button type="button" aria-label="Добавить ещё пачку">+</button></span>';
      badge.textContent = qty; badge.classList.toggle("on", qty > 0);
      var add = foot.querySelector(".cf-add, .cf-step button:last-child"), rem = foot.querySelector(".cf-step button:first-child");
      add.onclick = function () { qty++; toast.textContent = "В корзине: Эфиопия Буле Хора (" + grind + ") × " + qty; draw(); };
      if (rem) rem.onclick = function () { qty--; toast.textContent = qty ? "В корзине × " + qty : "Корзина пуста"; draw(); };
    }
    draw();
  }

  /* ---------- Демо: время и цена капсулы ---------- */
  function hotelDemo(root) {
    // Загрузка отеля по часам: 0 — свободно, 1 — средне, 2 — плотно. Цена часа зависит от загрузки.
    var hours = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
    var load = [0, 0, 1, 1, 0, 0, 0, 1, 2, 2, 1, 1, 1, 0, 0];
    var PRICE = { single: [800, 1000, 1200], double: [1200, 1500, 1800] };  // «от 800 / от 1200 руб/час», как на экране
    var COLORS = ["#8bc28c", "#e3b341", "#d9634c"];
    var type = "single", from = null, to = null;
    var grid = $(root, ".slot-grid"), box = $(root, ".price-box");
    grid.innerHTML = hours.map(function (h, i) {
      return '<button type="button" class="slot" style="--load:' + COLORS[load[i]] + '" aria-label="' + (gone[i] ? "Вернуть" : "Убрать") + " — " + r[0] + '" data-i="' + i + '">' + String(h).padStart(2, "0") + ":00</button>";
    }).join("");
    grid.addEventListener("click", function (e) {
      var b = e.target.closest(".slot"); if (!b) return;
      var i = +b.dataset.i;
      if (from === null || to !== null) { from = i; to = null; }
      else if (i < from) { from = i; }
      else { to = i; }
      draw();
    });
    segment(root, function (v) { type = v; draw(); });
    function draw() {
      grid.querySelectorAll(".slot").forEach(function (b, i) {
        var end = to === null ? from : to;
        b.classList.toggle("on", i === from || i === to);
        b.classList.toggle("mid", from !== null && i > from && i < end);
      });
      if (from === null) { box.innerHTML = "<small>Выберите начало и конец пребывания —<br>цена появится здесь</small><strong>—</strong>"; return; }
      var end = to === null ? from : to, sum = 0, parts = [0, 0, 0];
      for (var i = from; i <= end; i++) { sum += PRICE[type][load[i]]; parts[load[i]]++; }
      var n = end - from + 1;
      var words = ["свободно", "средне", "плотно"];
      var detail = parts.map(function (c, k) { return c ? c + " ч · " + PRICE[type][k] + " ₽ (" + words[k] + ")" : ""; }).filter(Boolean).join("<br>");
      box.innerHTML = "<small>" + String(hours[from]).padStart(2, "0") + ":00–" + String(hours[end] + 1).padStart(2, "0") + ":00 · " + n + " ч<br>" + detail + "</small><strong class=\"mono\">" + fmt(sum) + " ₽</strong>";
    }
    draw();
  }


  /* ---------- Демо: один выходной между сменами (правило из roster.py, график выдуманный) ---------- */
  function restDemo(root) {
    var out = root.querySelector(".demo-out");
    var DAYS = [16,17,18,19,20,21,22,23,24,25,26,27,28,29,30];
    var WD = ["пн","вт","ср","чт","пт","сб","вс"];
    var V = { before: "СВССВСВССВВСВСС", after: "ССВВССВВССВВССВ" };
    function draw(v) {
      // 16 ноября 2026 — понедельник: неделя на строку, как в календаре приложения.
      var row = V[v], lone = 0, html = '<div class="rest">' + WD.map(function (w) { return '<span class="rest-h">' + w + "</span>"; }).join("");
      DAYS.forEach(function (d, i) {
        var on = row[i] === "С", single = !on && row[i - 1] === "С" && row[i + 1] === "С";
        if (single) lone++;
        html += '<div class="rest-d' + (on ? " on" : "") + (single ? " lone" : "") + '"><b>' + d + "</b><i>" + (on ? "с 11" : single ? "1 день" : "") + "</i></div>";
      });
      out.innerHTML = html + '</div><p class="rest-count">Одиночных выходных у Вики: <b>' + lone + "</b></p>";
    }
    segment(root, draw); draw("before");
  }

  /* ---------- Демо: убрать из черновика и вернуть (как в редакторе графика) ---------- */
  function trashDemo(root) {
    var out = root.querySelector(".demo-out");
    var ROWS = [["Аня", ["10","","12","12",""]], ["Боря", ["","14","14","","10"]], ["Вика", ["12","","","11","11"]], ["Гоша", ["","10","10","","14"]]];
    var gone = {};
    function draw() {
      var h = '<table class="trash"><thead><tr><th></th><th>пн<b>23</b></th><th>вт<b>24</b></th><th>ср<b>25</b></th><th>чт<b>26</b></th><th>пт<b>27</b></th><th></th></tr></thead><tbody>';
      ROWS.forEach(function (r, i) {
        h += '<tr class="' + (gone[i] ? "gone" : "") + '"><td class="nm">' + r[0] + "</td>" + r[1].map(function (c) { return "<td>" + c + "</td>"; }).join("") +
          '<td class="act"><button type="button" aria-label="' + (gone[i] ? "Вернуть" : "Убрать") + " — " + r[0] + '" data-i="' + i + '">' + (gone[i] ? "Вернуть" : "×") + "</button></td></tr>";
      });
      var any = Object.keys(gone).filter(function (k) { return gone[k]; }).length;
      out.innerHTML = h + "</tbody></table>" + '<p class="trash-note">' + (any ? "Убранные остаются серыми со сменами. Вернуть можно до 30 ноября." : "Нажми ×, чтобы убрать человека из черновика.") + "</p>";
      out.querySelectorAll("button[data-i]").forEach(function (b) { b.onclick = function () { gone[b.dataset.i] = !gone[b.dataset.i]; draw(); }; });
    }
    draw();
  }

  /* ---------- Демо: тренинги — было (таблица + график, сверять самой) и стало (приглашение, тексты из trainings.py) ---------- */
  function trainDemo(root) {
    var out = root.querySelector(".demo-out"), chat = root.querySelector(".chat"), log = root.querySelector(".chat-log");
    var SESSION = "ср, 25 ноября, 12:00–14:30 — Вина Италии";
    var SHEET = [["Вина Италии", "Марина", "25.11 с 12:00 до 14:30", ["Аня", "", ""]],
                 ["Сервис и этикет", "Олег", "27.11 с 11:00 до 13:00", ["", "", ""]]];
    var WEEK = [["пн", 23, ""], ["вт", 24, "11"], ["ср", 25, ""], ["чт", 26, "12"], ["пт", 27, "11"], ["сб", 28, ""], ["вс", 29, "12"]];
    function before() {
      var h = '<div class="tr-sheet"><div class="tr-cap">Таблица тренингов · ноябрь</div>';
      SHEET.forEach(function (r) {
        h += '<div class="tr-row"><div><b>' + r[0] + "</b><small>ведёт " + r[1] + "</small></div><div class=\"tr-when\">" + r[2] + "</div><div class=\"tr-list\">" +
          r[3].map(function (n, i) { return "<span>" + (i + 1) + ". " + (n || "") + "</span>"; }).join("") + "</div></div>";
      });
      h += '</div><div class="tr-week"><div class="tr-cap">График Вики</div><div class="tr-days">';
      WEEK.forEach(function (d) {
        var mark = d[1] === 25 ? " ok" : d[1] === 27 ? " no" : "";
        h += '<div class="rest-d' + (d[2] ? " on" : "") + mark + '"><small>' + d[0] + "</small><b>" + d[1] + "</b><i>" + (d[2] || "вых") + "</i></div>";
      });
      out.innerHTML = h + '</div></div><p class="tr-note">25-го выходной — можно. 27-го смена — нельзя. Дальше Вика возвращается в таблицу и вписывает себя. Кто мог прийти, но не записался, менеджер не знает.</p>';
    }
    function after() {
      log.innerHTML = '<div class="msg hint">Вике, у которой 25-го выходной</div>';
      botSay(log, "Новости: в твой выходной тренинг. Ты должен идти ☠️\n" + SESSION + ", ведёт Марина", [["Записаться: 25.11 Вина Италии", function (b) {
        b.disabled = true;
        log.appendChild(el("div", "msg hint", "Открылась таблица со свободной строкой. В этом примере Вика сама вписывает туда своё имя."));
        setTimeout(function () { if (!b.isConnected || chat.style.display === "none") return;
          log.appendChild(el("div", "msg hint", "24 ноября, 18:00 · менеджеру"));
          botSay(log, "Тренинг завтра: " + SESSION + ".\nЗаписались: Вика.\nБыл выходной, но не записались: Боря, Ева.", [["Сначала", function () { after(); }]], 200); }, 700);
      }]], 0);
    }
    // У .chat свой display: flex, поэтому прячем стилем, а не атрибутом hidden.
    segment(root, function (v) { var b = v === "old"; out.style.display = b ? "" : "none"; chat.style.display = b ? "none" : ""; if (b) before(); else after(); });
    before(); chat.style.display = "none";
  }

  /* ---------- Демо: подсказки по меню (правила поиска из menu_store.py упрощены, блюда выдуманные) ---------- */
  function menuDemo(root) {
    var log = root.querySelector(".chat-log"), form = root.querySelector(".chat-form"), input = form.querySelector("input");
    var MENU = [
      { name: "Говяжьи щёчки с пюре", weight: "320 г", allergens: ["молоко", "сельдерей"], comp: ["говяжьи щёчки", "картофельное пюре", "лук шалот", "красное вино", "сливочное масло"], serving: "глубокая тарелка", page: 14 },
      { name: "Тыквенный суп", weight: "300 мл", allergens: ["молоко"], comp: ["тыква", "сливки", "лук", "имбирь"], serving: "бульонная чашка", page: 6 },
      { name: "Салат с ростбифом", weight: "220 г", allergens: ["горчица", "яйцо"], comp: ["ростбиф", "руккола", "красный лук", "горчичная заправка"], serving: "плоская тарелка", page: 9 },
      { name: "Сырники", weight: "250 г", allergens: ["глютен", "молоко", "яйцо"], comp: ["творог", "мука", "яйцо", "сметана"], serving: "плоская тарелка", page: 3 }
    ];
    function norm(t) { return t.toLowerCase().replace(/ё/g, "е").replace(/[^а-яa-z0-9 ]/g, " ").split(/\s+/).filter(Boolean); }
    function stem(w) { return w.length > 4 ? w.slice(0, Math.max(4, w.length - 2)) : w; }
    function card(d) {
      return "<b>" + esc(d.name) + "</b> · " + esc(d.weight) + "\n\n<b>Аллергены:</b> " + esc(d.allergens.join(", ")) + "\n\n<b>Состав:</b>\n" +
        d.comp.map(function (c) { return "• " + esc(c); }).join("\n") + "\n\n<b>Подача:</b> " + esc(d.serving) + "\n\n<i>Подсказки. Кухня, стр. " + d.page + "</i>";
    }
    function showCard(d) { var m = el("div", "msg bot", card(d)); setTimeout(function () { log.appendChild(m); log.scrollTop = log.scrollHeight; }, 280); }
    function answer(text) {
      var q = norm(text);
      if (q.indexOf("без") >= 0) return botSay(log, "Я могу показать указанные в карточке аллергены или найти блюда с ингредиентом. Для проверки блюда напиши его название.");
      // По названию — с окончаниями и опечатками в конце слова.
      var named = MENU.filter(function (d) { var n = norm(d.name); return q.length && q.every(function (w) { return n.some(function (x) { return x.indexOf(stem(w)) === 0; }); }); });
      if (named.length === 1) return showCard(named[0]);
      // По составу и аллергенам — строго, целым словом.
      // Окончания понимает, опечатки — нет: общее начало не короче max(4, длина короткого слова − 2), как same_word без опечаток.
      function same(w, x) { if (w === x) return true; var n = 0; while (n < w.length && n < x.length && w[n] === x[n]) n++; return n >= Math.max(4, Math.min(w.length, x.length) - 2); }
      var inside = MENU.filter(function (d) { var all = norm(d.comp.concat(d.allergens).join(" ")); return q.length && q.every(function (w) { return all.some(function (x) { return same(w, x); }); }); });
      if (inside.length) {
        var title = "Где есть «" + q.join(" ") + "» (по подсказкам):";
        return botSay(log, title, inside.map(function (d) { return [d.name + " · " + d.weight, function () { showCard(d); }]; }));
      }
      botSay(log, "Не нашёл такого в меню. Напиши название блюда или продукт, например «лук».");
    }
    function say(text) { meSay(log, text); answer(text); }
    form.addEventListener("submit", function (ev) { ev.preventDefault(); var v = input.value.trim(); if (v) { say(v); input.value = ""; } });
    root.querySelectorAll(".chips button").forEach(function (b) { b.addEventListener("click", function () { say(b.textContent); }); });
  }

  /* ---------- Демо: вечернее сообщение о конце смены (текст из schedule_chat.py) ---------- */
  function eveningDemo(root) {
    var log = root.querySelector(".chat-log");
    log.innerHTML = '<div class="msg hint">19 ноября, 23:10</div>';
    botSay(log, "Во сколько заканчиваешь смену 19 ноября 2026? Ответь на это сообщение временем, например 23:30.\nА если были чаевые — напиши сумму, например «чай 1500».", null, 0);
  }

  var DEMOS = { issue: issueDemo, album: albumDemo, approve: approveDemo, versions: versionsDemo, flow: flowDemo, gitlog: gitlogDemo, objections: objectionsDemo, pricetag: tagDemo, chat: chatDemo, wish: wishDemo, onboard: onboardDemo, steps: stepsDemo, photo: photoDemo, dayoff: dayoffDemo, publish: publishDemo, compare: compareDemo, night: nightDemo, sums: sumsDemo, scroll: scrollDemo, cap: capDemo, coffee: coffeeDemo, hotel: hotelDemo, rest: restDemo, trash: trashDemo, train: trainDemo, menu: menuDemo, evening: eveningDemo };
  document.querySelectorAll("[data-demo]").forEach(function (root) {
    var f = DEMOS[root.dataset.demo];
    if (f) try { f(root); } catch (e) { root.insertAdjacentHTML("beforeend", '<p class="demo-note">Демо не запустилось в этом браузере.</p>'); }
  });

  /* ---------- Время в Петербурге ---------- */
  var clock = document.getElementById("clock");
  if (clock) {
    var tf = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow" });
    var tick = function () { clock.textContent = tf.format(new Date()); };
    tick(); setInterval(tick, 15000);
  }

  /* ---------- Появление при прокрутке ---------- */
  var items = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) { items.forEach(function (i) { i.classList.add("in"); }); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: 0.08 });
  items.forEach(function (i) { io.observe(i); });

  /* Живой экран на весь айфон: страница сдвигается вниз на высоту статусбара (54 pt),
     как в настоящем телефоне, а её фон уходит под Dynamic Island */
  function insetFrame(frame) {
    var d, w;
    try { d = frame.contentDocument; w = frame.contentWindow; void d.body; } catch (e) { frame.parentNode.classList.add("banded"); return; }
    var st = d.createElement("style");
    var sb = frame.closest(".iphone").style.getPropertyValue("--sb");   // цвет под статусбаром, если задан у рамки
    st.textContent = "html{padding-top:54px!important;scrollbar-width:none}*{scrollbar-width:none}*::-webkit-scrollbar{display:none;width:0;height:0}" + (sb ? "html,body{background:" + sb + "!important}" : "");
    d.head.appendChild(st);
    function shift() {                                   // шапки с position: fixed тоже опускаем под статусбар; фоны во весь экран не трогаем
      d.querySelectorAll("body *").forEach(function (el) {
        if (el.dataset.pfShifted) return;
        var cs = w.getComputedStyle(el);
        if (cs.position !== "fixed" && cs.position !== "sticky") return;
        if (cs.top === "auto" || parseFloat(cs.top) >= 54 || el.offsetHeight > w.innerHeight * 0.6) return;
        el.dataset.pfShifted = "1";
        el.style.setProperty("top", (parseFloat(cs.top) + 54) + "px", "important");
      });
    }
    shift();
    for (var k = 1; k <= 12; k++) setTimeout(shift, k * 700);   // шапки, которые страница дорисует позже
  }
  document.querySelectorAll(".live-phone.iphone iframe").forEach(function (f) {
    var done = false, run = function () { if (!done) { done = true; insetFrame(f); } };
    f.addEventListener("load", run);
    try { if (f.contentDocument.readyState === "complete" && f.contentWindow.location.href !== "about:blank") run(); } catch (e) {}   // кадр успел загрузиться раньше скрипта
  });
})();
