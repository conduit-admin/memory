/* Лучезарность (до 2026-10-07 — «Хранилище») — читалка заметок.
   Сборки нет: Pages раздаёт репозиторий как есть, страница читает data/ прямо в
   браузере. Всё, что нужно знать о базе заранее, лежит в data/index.json —
   его пишет tools/publish.py, потому что каталог браузеру не перечислить. */

(function () {
  "use strict";

  var DATA = null;      /* index.json */
  var CFG = null;       /* config.json */
  var BY_SLUG = {};     /* имя файла без расширения → заметка */
  var BY_FILE = {};     /* имя файла без расширения → приложенный файл */
  var DOC_BY_PDF = {};  /* путь PDF → документ TeX, у которого есть название */
  var BACK = {};        /* путь → кто на него ссылается */
  var VIEW = "proekty";
  var V = "";           /* метка сборки в адресах данных */

  /* Стадии производства ролика по порядку: класс берётся по месту в списке,
     чтобы цвет не приходилось задавать в двух местах. */
  var STAGES = ["не начат", "программируется",
                "озвучивается и монтируется", "готов", "выложен"];

  /* Цвет раздела. Список закреплён, а не выведен из хеша имени: цвет ничего
     не значит сам по себе, но прыгать при переименовании он не должен. */
  var SECTION = {
    "physics": "var(--s1)",
    "math": "var(--s5)",
    "ml": "var(--s6)",
    "manim": "var(--s2)",
    "web": "var(--s7)",
    "tex": "var(--s4)",
    "tutoring": "var(--s8)",
    "algo": "var(--s3)"
  };

  function sectionColor(folder) {
    var root = String(folder || "").split("/")[0];
    return SECTION[root] || "var(--s8)";
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function noteAt(path) {
    for (var i = 0; i < DATA.notes.length; i++) {
      if (DATA.notes[i].path === path) return DATA.notes[i];
    }
    return null;
  }

  /* ── прямые ссылки ───────────────────────────────────────

     С 2026-10-07 файл открывается по первому нажатию: строка, карточка
     и вики-ссылка ведут прямо в PDF, сайт — прямо на сайт, ролик — прямо
     на видео. Промежуточная страница «о файле» снята: за файлом приходят,
     чтобы его читать, а справку о нём не открывал никто (владелец).
     Всё, что уводит с сайта, открывается в новой вкладке — сам сайт
     остаётся на месте, и вернуться к списку можно без «назад». */
  function pdfHref(path) {
    return "data/notes/" + encodeURI(path) + V;
  }

  function outward(a) {
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  }

  function isOut(href) {
    return href.charAt(0) !== "#";
  }

  /* ── скачать ─────────────────────────────────────────────

     С 2026-10-20 рядом с каждым PDF — кнопка «Скачать» (владелец). Строка
     и карточка по-прежнему открывают файл; кнопка сохраняет его. Она стоит
     рядом со ссылкой, а не внутри: ссылка в ссылке — неверная разметка,
     и читалка экрана слила бы обе цели в одну. Появляется сама у всего,
     что ведёт в PDF, поэтому новый раздел с файлами получит её без правок. */
  function pdfPath(href) {
    var m = /^data\/notes\/([^?#]+\.pdf)(?:[?#]|$)/i.exec(href || "");
    return m ? decodeURI(m[1]) : null;
  }

  /* Имя сохранённого файла — название документа, а не слаг: файл
     пересылают ученикам, и «Неравенства. Домашка.pdf» им понятнее
     «neravenstva-dz.pdf». У листков репетиторства название — тема, общая
     для урока, домашки и разборов, поэтому к нему дописан вид: иначе
     все файлы темы сохранялись бы под одним именем. Знаки, запрещённые
     в именах файлов, — пробелом. */
  function downloadName(path) {
    var doc = DOC_BY_PDF[path];
    var title = (doc && doc.title) || seriesTitle(path);
    if (!title) return fileName(path);
    if (doc && doc.group === "tutoring") title += ". " + kindOf(doc.tex.replace(/\.tex$/, "")).label;
    else if (doc && isPhysics(doc)) title = physName(doc, title);
    else if (doc && isMl(doc) && doc.vid) title += ". " + doc.vid;
    return title.replace(/[\\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() + ".pdf";
  }

  /* По физике серия и разбор к ней называются одинаково — темой серии,
     а теория бывает тёзкой зачётного конспекта. К имени дописаны номер
     и вид, у теории и эксперимента — название их блока. */
  function physName(doc, title) {
    var m = /^set-0*(\d+)(-solution)?\.tex$/.exec(doc.tex);
    if (m) return (m[2] ? "Разбор серии " : "Серия ") + m[1] + ". " + title;
    var sub = doc.group.replace(/^physics\/?/, "");
    var g = PHYS_GROUPS.filter(function (g) { return g[0] === sub; })[0];
    return g ? title + ". " + g[1] : title;
  }

  function downloadLink(path) {
    var a = el("a", "dl");
    a.href = pdfHref(path);
    a.setAttribute("download", downloadName(path));
    a.setAttribute("aria-label", "Скачать: " + downloadName(path).replace(/\.pdf$/, ""));
    a.title = "Скачать";
    a.appendChild(icon("download"));
    return a;
  }

  /* Карточка файла и кнопка — в общей коробке, кнопка поставлена поверх
     карточки у правого края. Сама карточка остаётся прежней ссылкой,
     и всё, что дописывается в неё потом, — счёт задач у серий по физике, —
     устроено как раньше. */
  function withDownload(card, path) {
    var box = el("div", "doc-box");
    box.appendChild(card);
    box.appendChild(downloadLink(path));
    return box;
  }

  /* ── разбор markdown ─────────────────────────────────────

     Порядок здесь важнее самого разбора. Формулы и код вынимаются из текста
     ДО marked: иначе `_` внутри $a_1$ становится курсивом, а `*` — списком,
     и формула разваливается ещё до того, как её увидит KaTeX. */

  function splitCode(src) {
    /* Ограждённые блоки и код в строке отдаются marked нетронутыми: внутри них
       ни формул, ни вики-ссылок искать нельзя. Чётные куски — обычный текст. */
    return src.split(/(```[\s\S]*?```|`[^`\n]*`)/);
  }

  function extractMath(text, store) {
    /* Сначала выключные, потом строчные — иначе $$ съедается как два пустых $. */
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, function (_, tex) {
      store.push({ tex: tex, display: true });
      return '<span class="math" data-i="' + (store.length - 1) + '"></span>';
    });
    return text.replace(/\$([^\$\n]+?)\$/g, function (_, tex) {
      store.push({ tex: tex, display: false });
      return '<span class="math" data-i="' + (store.length - 1) + '"></span>';
    });
  }

  function wikiLinks(text) {
    /* [[имя]] и [[имя|подпись]]. Имя разрешается по файлу без расширения — так
       же, как оно пишется в заметках. Не нашлось — ссылка остаётся, но
       помечается: видно, куда база растёт. */
    return text.replace(/\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g, function (_, name, label) {
      var key = name.trim();
      var note = BY_SLUG[key];
      /* Не заметка — может быть приложенный файл: PDF лежит рядом с заметками
         и линкуется тем же `[[имя]]`. Иначе каждый новый задачник или листок
         требовал бы правки кода, а сайт обязан справляться с ними сам. */
      var file = note ? null : BY_FILE[key];
      /* Без явной подписи показываем заголовок заметки, а не слаг: в тексте
         разбора «pvo-na-perpendikulyarnoy-grani» читается как имя файла,
         которым оно и является, а нужно название приёма. У PDF, собранного
         из TeX, название берётся из титула документа — тем же, что стоит
         в списках; у прочих PDF названия, кроме имени файла, нет. */
      var doc = file ? DOC_BY_PDF[file.path] : null;
      var shown = label ? label.trim()
        : (note ? note.title : (doc ? doc.title : (file ? file.title : key.trim())));
      if (note) return "[" + shown + "](#/n/" + encodeURI(note.path) + ")";
      if (file) return "[" + shown + "](" + pdfHref(file.path) + ")";
      return "[" + shown + "](#/missing)";
    });
  }

  function renderMath(host, math) {
    host.querySelectorAll("span.math").forEach(function (node) {
      var m = math[+node.dataset.i];
      try {
        katex.render(m.tex, node, { displayMode: m.display, throwOnError: false });
      } catch (e) {
        /* Неверная формула не должна уносить страницу: показываем исходник. */
        node.textContent = "$" + m.tex + "$";
      }
    });
  }

  /* Одна строка markdown без абзаца вокруг — для подписей, собранных из ячеек
     таблицы: формулы и код в них те же, что и в тексте заметки. */
  function renderInline(src, host) {
    var math = [];
    var parts = splitCode(src);
    for (var i = 0; i < parts.length; i += 2) {
      parts[i] = extractMath(parts[i], math);
    }
    host.innerHTML = marked.parseInline(parts.join(""), { breaks: false, gfm: true });
    renderMath(host, math);
  }

  function renderMarkdown(src, host) {
    var math = [];
    var parts = splitCode(src);
    for (var i = 0; i < parts.length; i += 2) {
      parts[i] = wikiLinks(extractMath(parts[i], math));
    }
    host.innerHTML = marked.parse(parts.join(""), { breaks: false, gfm: true });
    renderMath(host, math);

    host.querySelectorAll('a[href="#/missing"]').forEach(function (a) {
      a.className = "missing";
      a.title = "заметки пока нет";
      a.removeAttribute("href");
    });

    /* Ссылки наружу и на файлы — в новой вкладке: заметка остаётся открытой. */
    host.querySelectorAll("a[href]").forEach(function (a) {
      if (isOut(a.getAttribute("href"))) outward(a);
    });

    /* Над каждым блоком кода — «Копировать»: в заметках так лежат промпты
       ролей и команды, и выделять их пальцем на телефоне мучительно.
       Кнопка над блоком, а не поверх него: поверх она закрывала бы конец
       первой строки. */
    host.querySelectorAll("pre").forEach(function (pre) {
      var wrap = el("div", "pre-wrap");
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(copyButton(function () { return pre.innerText.replace(/\n$/, ""); },
                                  "Скопировать блок"));
      wrap.appendChild(pre);
    });

    /* Широкое прокручивается внутри себя: горизонтальной полосы у страницы быть
       не должно, иначе на телефоне уезжает вся вёрстка. */
    host.querySelectorAll("table").forEach(function (t) {
      var box = el("div", "scroll-x");
      t.parentNode.insertBefore(box, t);
      box.appendChild(t);
    });
  }

  /* ── разбивка заметки на блоки ───────────────────────────

     Разбор задачи — не сплошной текст: условие, идея, решение и то, где всё
     сломалось, читаются по-разному и ищутся по-разному. Поэтому каждый раздел
     второго уровня становится отдельным блоком с цветной линией слева.

     Цвет здесь ровно то же, что и везде на сайте: он отличает одно от другого
     и ничего не значит сам по себе. Панелей внутри панели не заводим — вложенное
     стекло выглядит коробкой в коробке; хватает линии и заголовка.

     Названия разделов заданы списком, а не угаданы: у задачи и у приёма они
     разные, но роль совпадает — «Суть» приёма это то же место, что «Ключевая
     идея» задачи. Незнакомый заголовок получает нейтральный блок, поэтому
     новый раздел в шаблоне не требует правки кода. */
  var SECTION_KIND = {
    "условие": "cond",
    "триггер": "cond",
    "ключевая идея": "idea",
    "суть": "idea",
    "решение": "sol",
    "пример": "sol",
    "проблемы": "prob",
    "где застрял": "prob",
    "моя ошибка": "prob",
    "границы применимости": "prob",
    "типичная ошибка": "prob",
    "приёмы": "bare",
    "связанные": "bare",
    "задачи": "bare"
  };

  function groupSections(host) {
    var kids = Array.prototype.slice.call(host.childNodes);
    var current = null;
    kids.forEach(function (node) {
      if (node.nodeType === 1 && node.tagName === "H2") {
        var key = node.textContent.trim().toLowerCase();
        current = el("section", "blk blk-" + (SECTION_KIND[key] || "plain"));
        host.insertBefore(current, node);
        current.appendChild(node);
        return;
      }
      /* Всё до первого заголовка — вводный текст, он остаётся как есть. */
      if (current) current.appendChild(node);
    });
  }

  /* ── сборка блоков ───────────────────────────────────── */

  /* На плашке только название и, если передано, число документов справа.
     Пояснения оттуда убраны: они удлиняли строку — на узком экране плашка
     вылезала за край, — а сказать что-то важное всё равно не успевали. */
  /* Значок раздела — по его названию, чёрным на золотой плашке заголовка.
     Раздел без своего значка получает солнце из лучей знака — так новый
     блок появляется и без правки этого списка. */
  var BLOCK_ICON = {
    "Актуальное": "sparkles", "Найдено": "search", "Анимации": "clapper", "Сайты": "browser",
    "Репетиторство": "board", "Статьи": "book", "Стили": "palette",
    "Шпаргалки": "bookmark", "Конспекты": "book", "Серии": "sigma",
    "Гробарий": "archive", "План обучения": "flag", "Разборы": "listcheck",
    "Эксперимент": "flask", "Теория": "book", "Роли": "compass",
    "Машинное обучение": "book", "Математика": "sigma", "Python": "book"
  };

  /* «Серии» есть и в «Математике», и в «Физике»: у физики свой значок. */
  function blockIcon(title) {
    if (VIEW === "physics" && title === "Серии") return "atom";
    return BLOCK_ICON[title] || "sun";
  }

  function block(main, title, tone, count) {
    var box = el("section", "block");
    var head = el("div", "block-head " + tone);
    var mark = el("span", "block-icon");
    mark.appendChild(icon(blockIcon(title)));
    head.appendChild(mark);
    head.appendChild(el("h2", null, title));
    if (count != null) head.appendChild(el("span", "block-count", String(count)));
    box.appendChild(head);
    var list = el("div", "list");
    box.appendChild(list);
    main.appendChild(box);
    return list;
  }

  /* ── раскрывающиеся группы ───────────────────────────────

     Группа — родной <details>: раскрывается без скрипта, клавиатурой
     и читалкой экрана, и работает раньше, чем страница досчитает остальное.
     В закрытом виде экран — оглавление: строка на тему, у каждой видно,
     сколько внутри и когда последний раз менялось.

     Внутри не карточки, а строки на той же панели: стекло в стекле
     выглядит коробкой в коробке. Какие группы открыты, помнит браузер
     читателя — это его удобство, а не данные: в приватном окне всё просто
     закрыто, и страница от этого не ломается. */
  function isOpen(id) {
    try { return localStorage.getItem("open:" + id) === "1"; } catch (e) { return false; }
  }

  function remember(id, on) {
    try {
      if (on) localStorage.setItem("open:" + id, "1");
      else localStorage.removeItem("open:" + id);
    } catch (e) { /* хранилище недоступно — помнить просто нечем */ }
  }

  function group(list, id, title, meta, sub) {
    var box = el("details", "group");
    box.open = isOpen(id);
    var head = el("summary", "group-head");
    var name = el("span", "group-title");
    name.appendChild(el("span", null, title));
    if (sub) name.appendChild(el("span", "group-sub", sub));
    head.appendChild(name);
    if (meta) head.appendChild(el("span", "group-meta", meta));
    head.appendChild(el("span", "chev"));
    box.appendChild(head);
    var body = el("div", "group-body");
    box.appendChild(body);
    box.addEventListener("toggle", function () { remember(id, box.open); });
    list.appendChild(box);
    return body;
  }

  /* Строка группы: подпись, под ней при нужде вторая строка, справа тихая
     пометка — номер подтемы или дата. Точка слева — цвет вида документа
     (урок, домашка, разбор) или стадии ролика: различать, не читая слова.
       o.aside — справа, o.sub — вторая строка, o.dot — класс цвета точки,
       o.color — цвет точки прямо (раздел в «Актуальном» и в поиске),
       o.thumb — миниатюра первой страницы, она встаёт на место точки,
       o.logo — готовый значок картинкой (у сайтов — их фавикон), на том же месте,
       o.label — подпись для читалки экрана, если видимой мало. */
  function row(body, href, label, o) {
    o = o || {};
    var a = el("a", "row" + (o.dot ? " " + o.dot : "") + (o.thumb ? " has-thumb" : ""));
    a.href = href;
    if (isOut(href)) outward(a);
    if (o.label) a.setAttribute("aria-label", o.label);
    if (o.color) a.style.setProperty("--dot", o.color);
    if (o.thumb) a.appendChild(thumbImg(o.thumb, "row-thumb"));
    else if (o.logo) {
      var img = el("img", "row-logo");
      img.src = pdfHref(o.logo);
      img.alt = "";
      img.width = img.height = 46;
      a.appendChild(img);
    } else if (o.icon) {
      var tile = el("span", "row-icon");
      tile.appendChild(icon(o.icon));
      a.appendChild(tile);
    } else if (o.dot || o.color) a.appendChild(el("span", "row-dot"));
    var text = el("span", "row-label");
    text.appendChild(el("span", null, label));
    if (o.sub) text.appendChild(el("span", "row-sub", o.sub));
    a.appendChild(text);
    if (o.aside) a.appendChild(el("span", "row-aside", o.aside));
    var path = pdfPath(href);
    if (path) {
      var box = el("div", "row-box");
      box.appendChild(a);
      box.appendChild(downloadLink(path));
      body.appendChild(box);
    } else body.appendChild(a);
    return a;
  }

  /* Миниатюра первой страницы — у каждого PDF (рисует tools/publish.py);
     у документов A5 это обложка, у A4 — лист с началом текста. Размеры заданы в разметке,
     чтобы строка не прыгала, пока картинка едет; подпись пустая — рядом
     стоит название, и читалке повторять его незачем. */
  function thumbImg(src, cls) {
    var img = el("img", "thumb " + cls);
    img.src = src + V;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.width = 200;
    img.height = 283;
    return img;
  }

  /* Панель без раскрытия — та же группа, только всегда открытая и без шапки:
     для коротких блоков, где прятать нечего, а семь отдельных карточек
     съедали полтора экрана. */
  function panel(list) {
    var box = el("div", "group panel");
    var body = el("div", "group-body");
    box.appendChild(body);
    list.appendChild(box);
    return body;
  }

  function files(n) {
    return n + " " + plural(n, "файл", "файла", "файлов");
  }

  function shortDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? m[3] + "." + m[2] : "";
  }


  function fileName(path) {
    return String(path).split("/").pop();
  }

  function card(note, opts) {
    opts = opts || {};
    var a = el("a", "card");
    a.href = "#/n/" + encodeURI(note.path);
    a.style.setProperty("--sec", sectionColor(note.folder));

    var top = el("div", "card-top");
    top.appendChild(el("span", "card-title", note.title));

    /* Метки и имя файла лежат в одной обойме: перенесясь на узком экране, они
       уходят вниз вместе и остаются прижатыми вправо, а не рассыпаются
       по краям строки. */
    var meta = el("div", "card-meta");
    if (opts.stage != null) {
      var i = STAGES.indexOf(opts.stage);
      meta.appendChild(el("span", "stage stage-" + (i < 0 ? 0 : i), opts.stage));
    }
    if (opts.tag) meta.appendChild(el("span", "tag", opts.tag));
    /* Имени файла на карточке нет: слаг — это транслитерация заголовка, который
       уже стоит рядом, и второй раз он только сорит. Тип заметки не показываем
       тоже: это служебное слово из фронтматтера, читателю оно ничего не
       говорит, а место в списке и так объясняет, что перед ним. */
    top.appendChild(meta);
    a.appendChild(top);

    if (opts.note) a.appendChild(el("div", "card-note", opts.note));
    return a;
  }

  /* Карточка документа открывает сам PDF. С миниатюрой обложки — слева
     картинка, справа название. Метки «PDF» и имени файла нет с 2026-10-11
     (владелец: не нужны) — что карточка открывает PDF, и так понятно.
     С 2026-10-20 справа на ней — «Скачать», см. withDownload. */
  function texCard(d) {
    var a = el("a", "card" + (d.thumb ? " has-thumb" : ""));
    a.href = d.pdf ? pdfHref(d.pdf) : "#/";
    if (d.pdf) outward(a);
    a.style.setProperty("--sec", docColor(d));
    var top = el("div", "card-top");
    top.appendChild(el("span", "card-title", d.title));
    if (d.thumb) {
      a.appendChild(thumbImg(d.thumb, "card-thumb"));
      var body = el("div", "card-body");
      body.appendChild(top);
      a.appendChild(body);
    } else a.appendChild(top);
    return d.pdf ? withDownload(a, d.pdf) : a;
  }

  /* Цвет документа — цвет раздела, где он живёт. Листки репетиторства,
     физики и ИИ лежат не в tex/ — и цвет у них свой. */
  function docColor(d) {
    return sectionColor(d.group === "tutoring" ? "tutoring"
      : (isPhysics(d) ? "physics" : (isMl(d) ? "ml" : "tex")));
  }

  /* Что это за документ — одной строкой, для «Свежего» и поиска, где
     документы из всех разделов идут вперемешку и место их не объясняет. */
  function docKind(d) {
    if (d.group === "tutoring") {
      return kindOf(d.tex.replace(/\.tex$/, "")).label + " · репетиторство";
    }
    if (isPhysics(d)) return "Физика";
    /* Урок и шпаргалка называются одинаково — подпись говорит, где что. */
    if (isMl(d)) return (d.vid ? d.vid + " · " : "") + "ИИ";
    var readme = d.group ? noteAt("tex/documents/" + d.group + "/README.md") : null;
    return readme ? readme.title : "Статья";
  }

  /* ── значки ──────────────────────────────────────────────

     Набор маленький и свой: линия 1.8 на сетке 24, скругления — как у букв
     гарнитуры. Значок выбирается полем `znachok` во фронтматтере, цвет
     приходит вместе с ним — краска из набора сайта. Незнакомое имя даёт
     нейтральную точку: новая роль появится и без нового рисунка. */
  var SVG_NS = "http://www.w3.org/2000/svg";

  var ICONS = {
    /* Значки разделов упрощены 2026-10-08 (владелец: «все значки вкладок
       упростить»): по одной-две линии, без мелочи — точек, штрихов,
       подписей внутри. Атом — две орбиты вместо трёх, доска — без графика,
       книга — геометрией, «Стили» — круг наполовину, «План» — флажок,
       «Разборы» — галочка, у хлопушки, окна, архива, колбы и искр снята
       мелочь. */
    atom: { c: "var(--s1)", d: '<ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(45 12 12)"/>' +
      '<ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-45 12 12)"/>' },
    sigma: { c: "var(--s5)", d: '<path d="M17.5 5H6.5l6.5 7-6.5 7h11"/>' },
    nodes: { c: "var(--s6)", d: '<path d="M5 7l7 0M5 7l7 10M5 17l7-10M5 17l7 0M12 7l7 5M12 17l7-5"/>' +
      '<g fill="currentColor" stroke="none"><circle cx="5" cy="7" r="2.2"/>' +
      '<circle cx="5" cy="17" r="2.2"/><circle cx="12" cy="7" r="2.2"/>' +
      '<circle cx="12" cy="17" r="2.2"/><circle cx="19" cy="12" r="2.2"/></g>' },
    board: { c: "var(--s3)", d: '<rect x="3" y="4" width="18" height="12" rx="1.6"/>' +
      '<path d="M12 16v4"/>' },
    page: { c: "var(--s7)", d: '<path d="M6.5 3h7.5l4.5 4.5V21h-12z"/>' +
      '<path d="M14 3v4.5h4.5M9.5 12.5h6M9.5 16.5h6"/>' },
    film: { c: "var(--s2)", d: '<rect x="3" y="5" width="18" height="14" rx="2.2"/>' +
      '<path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/>' },
    megaphone: { c: "var(--s4)", d: '<path d="M3.5 10v4h3l7 4.5v-13l-7 4.5z"/>' +
      '<path d="M16.5 9.5a3.5 3.5 0 0 1 0 5M19 7a7 7 0 0 1 0 10"/>' },
    shield: { c: "var(--s8)", d: '<path d="M12 3l7 3v5.2c0 4.4-2.9 7.9-7 9.8-4.1-1.9-7-5.4-7-9.8V6z"/>' +
      '<path d="M9 12.2l2.1 2.1L15.2 10"/>' },
    compass: { c: "var(--s8)", d: '<circle cx="12" cy="12" r="9"/>' +
      '<path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/>' },
    map: { c: "var(--s8)", d: '<path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z"/>' +
      '<path d="M9 4v13.5M15 6.5V20"/>' },
    /* Гантель — роль «Тренер» с 2026-10-20, рисунок с 22.10: гриф и два диска
       с торцами. Плитки ролей спрятаны с 2026-10-08 (style.css), так что
       видно его станет, только если значки вернут, — набор держим полным. */
    dumbbell: { c: "var(--s8)", d: '<path d="M8 12h8M2.5 10v4M21.5 10v4"/>' +
      '<rect x="4.5" y="6.5" width="3.5" height="11" rx="1.2"/>' +
      '<rect x="16" y="6.5" width="3.5" height="11" rx="1.2"/>' },
    sun: { c: "var(--gold)", d: '<circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/>' +
      '<path d="M12 2v3.4M12 18.6V22M2 12h3.4M18.6 12H22M4.9 4.9l2.4 2.4M16.7 16.7l2.4 2.4M4.9 19.1l2.4-2.4M16.7 7.3l2.4-2.4"/>' },
    globe: { c: "var(--violet)", d: '<circle cx="12" cy="12" r="9"/>' +
      '<path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>' },
    palette: { c: "var(--violet)", d: '<circle cx="12" cy="12" r="8.5"/>' +
      '<path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>' },
    book: { c: "var(--violet)", d: '<path d="M3 6l9 2 9-2v12l-9 2-9-2zM12 8v12"/>' },
    bookmark: { c: "var(--violet)", d: '<path d="M7 3.5h10V21l-5-4-5 4z"/>' },
    archive: { c: "var(--violet)", d: '<rect x="3.5" y="4" width="17" height="4.5" rx="1"/>' +
      '<path d="M5 8.5V20h14V8.5"/>' },
    flask: { c: "var(--violet)", d: '<path d="M9.5 3.5h5M10.5 3.5v6L5 20h14L13.5 9.5v-6"/>' },
    listcheck: { c: "var(--violet)", d: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' },
    flag: { c: "currentColor", d: '<path d="M6 21V4h11l-2.5 4 2.5 4H6"/>' },
    search: { c: "var(--violet)", d: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>' },
    layers: { c: "var(--violet)", d: '<path d="M12 3.5l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>' },
    file: { c: "var(--violet)", d: '<path d="M6.5 3h7.5l4.5 4.5V21h-12z"/><path d="M14 3v4.5h4.5"/>' },
    copy: { c: "currentColor", d: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2"/>' +
      '<path d="M15.5 8.5V6.2a2.2 2.2 0 0 0-2.2-2.2H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2h2.3"/>' },
    check: { c: "currentColor", d: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' },
    /* просто стрелка вниз, без лотка под ней — как «↓» на кондуите кружка */
    download: { c: "currentColor", d: '<path d="M12 4v15.5M5.5 13l6.5 6.5 6.5-6.5"/>' },
    /* Карандаш — строка редактора сайта, у которого нет своего значка
       редактора (поле redaktor_znachok). */
    pencil: { c: "currentColor", d: '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z"/>' +
      '<path d="M13.5 7l3 3"/>' },
    /* Хлопушка — «Анимации» с 2026-10-08, вместо экрана с треугольником
       (film; владелец попросил заменить). film оставлен: его может назвать
       поле znachok у роли. */
    clapper: { c: "currentColor", d: '<rect x="3" y="10" width="18" height="10" rx="1.8"/>' +
      '<path d="M3 10l16.4-4.4"/>' },
    /* Окно браузера — «Сайты» с 2026-10-08, вместо глобуса (владелец
       попросил переделать): строка с адресом и три точки — сайт, а не
       география. Глобус остался значком строки сайта без своего. */
    browser: { c: "currentColor", d: '<rect x="3" y="4.5" width="18" height="15" rx="2.4"/>' +
      '<path d="M3 9h18"/>' },
    /* Искры — «Актуальное» (прежде «Свежее») с 2026-10-08: новое, только что появилось. Солнце
       осталось значком по умолчанию для разделов без своего. */
    sparkles: { c: "currentColor", d: '<path d="M12 3.5c.7 5 3.5 7.8 8.5 8.5-5 .7-7.8 3.5-8.5 8.5-.7-5-3.5-7.8-8.5-8.5 5-.7 7.8-3.5 8.5-8.5z"/>' }
  };

  function icon(name) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.innerHTML = (ICONS[name] || { d: '<circle cx="12" cy="12" r="4" fill="currentColor"/>' }).d;
    return svg;
  }

  /* ── копирование ─────────────────────────────────────────

     Буфер обмена — через Clipboard API, а где его нет (старый браузер,
     страница не по https) — через выделенное скрытое поле. Текст обязан
     быть под рукой в момент нажатия: после ожидания сети браузер копировать
     уже не разрешает, поэтому промпты ролей лежат прямо в индексе. */
  function copyText(text) {
    function legacy() {
      var area = el("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(area);
      return ok ? Promise.resolve() : Promise.reject();
    }
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(legacy);
    }
    return legacy();
  }

  /* Кнопка «Копировать»: значок и слово, после нажатия — галочка
     и «Скопировано» на полторы секунды. Слово объявляется читалке экрана.
     На узком экране слово прячется, остаётся значок — название кнопки
     для читалки задано отдельно и полностью. */
  function copyButton(getText, label) {
    var b = el("button", "copy");
    b.type = "button";
    b.setAttribute("aria-label", label);
    var mark = icon("copy");
    var word = el("span", "copy-label", "Копировать");
    word.setAttribute("aria-live", "polite");
    b.appendChild(mark);
    b.appendChild(word);
    var timer = null;
    b.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      copyText(getText()).then(function () {
        b.classList.add("done");
        b.replaceChild(icon("check"), b.firstChild);
        word.textContent = "Скопировано";
      }, function () {
        word.textContent = "Не вышло";
      }).then(function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          b.classList.remove("done");
          b.replaceChild(icon("copy"), b.firstChild);
          word.textContent = "Копировать";
        }, 1500);
      });
    });
    return b;
  }

  /* ── роли ────────────────────────────────────────────────

     Карточка роли: значок в тихой плитке её цвета, название, строка
     `kratko` и кнопка «Копировать» — за промптом сюда и приходят, и открывать
     файл ради него не надо. Нажатие на саму карточку открывает файл роли:
     там пояснения, что читать и почему. Отбор по типу, а не по папке:
     новый файл роли появляется сам; порядок — поле `poryadok`. */
  function roleCard(n) {
    var ic = ICONS[n.fm.znachok] || { c: "var(--s8)" };
    var box = el("div", "card role");
    box.style.setProperty("--c", ic.c);
    var a = el("a", "role-main");
    a.href = "#/n/" + encodeURI(n.path);
    var tile = el("span", "role-icon");
    tile.appendChild(icon(n.fm.znachok));
    a.appendChild(tile);
    var text = el("span", "role-text");
    text.appendChild(el("span", "card-title", n.title));
    if (n.fm.kratko) text.appendChild(el("span", "card-note", n.fm.kratko));
    a.appendChild(text);
    box.appendChild(a);
    if (n.prompt) {
      box.appendChild(copyButton(function () { return n.prompt; },
                                 "Скопировать промпт: " + n.title));
    }
    return box;
  }

  function roleOrder(n) {
    var p = +n.fm.poryadok;
    return isFinite(p) && p > 0 ? p : 999;
  }

  function empty(list, text) {
    list.appendChild(el("div", "empty", text));
  }

  /* ── вкладка «Проекты» ───────────────────────────────── */

  function byVid(vid) {
    return DATA.notes.filter(function (n) { return n.fm.vid === vid; })
      .sort(function (a, b) { return a.title.localeCompare(b.title, "ru"); });
  }

  /* Канал — своей панелью над роликами (владелец, 2026-10-17). Адрес —
     поле `youtube` в шапке заметки, сейчас manim/channel/README.md; появится
     поле `telegram` — встанет второй строкой без правки кода. Сайт ищет
     поле, а не файл. Лицо строки — знак из шапки сайта: сайт назван
     по каналу, и знак у них один. В счёт роликов канал не идёт. */
  var CHANNELS = [["youtube", "Канал на YouTube"], ["telegram", "Канал в Telegram"]];

  function channelPanel(list) {
    var links = [];
    CHANNELS.forEach(function (c) {
      DATA.notes.forEach(function (n) {
        if (n.fm[c[0]]) links.push({ href: n.fm[c[0]], label: c[1] });
      });
    });
    if (!links.length) return;
    var body = panel(list);
    var mark = document.querySelector(".brand-logo");
    links.forEach(function (l) {
      var a = row(body, l.href, l.label,
                  { sub: l.href.replace(/^https?:\/\/(www\.)?/, "") });
      if (!mark) return;
      var face = mark.cloneNode(true);
      face.setAttribute("class", "row-logo");
      a.insertBefore(face, a.firstChild);
    });
  }

  /* Репетиторство — по темам. Вид документа и тема читаются из имени файла,
     как их и заводят: `sravneniya`, `sravneniya-dz`, `sravneniya-razbor`,
     `parametr-dz-01`, `parametr-zanyatie-01-razbor`. Занятие из двух листков
     делится хвостом части: `diagnostika-veroyatnost-voprosy` и `-zadachi`
     (с 2026-11-03; до того каждая часть вставала отдельной темой с тем же
     названием). Тема — то, что осталось без хвоста; новый урок, домашка
     или разбор встают в свою тему сами.

     Внутри темы — в порядке цикла: урок или его части, разбор, занятия,
     домашки и их разборы. Темы — свежие сверху: открывают обычно последнюю. */
  var KIND = /^(.*?)(-zanyatie-(\d+))?(-dz(?:-(\d+))?)?(-(voprosy|zadachi))?(-razbor)?$/;
  /* Части листка: порядок на занятии, подпись самой части и её разбора. */
  var PARTS = { voprosy: [1, "Вопросы", "Разбор вопросов"],
                zadachi: [2, "Задачи", "Разбор задач"] };

  function kindOf(stem) {
    var m = KIND.exec(stem);
    var razbor = !!m[8], num = +(m[3] || m[5] || 0), part = PARTS[m[7]];
    var k;
    if (m[2]) k = { label: (razbor ? "Разбор занятия " : "Занятие ") + num, rank: razbor ? 3 : 2 };
    else if (m[4]) k = { label: (razbor ? "Разбор домашки" : "Домашка") + (num ? " " + num : ""),
                         rank: razbor ? 5 : 4 };
    else if (part) k = { label: part[razbor ? 2 : 1], rank: razbor ? 1 : 0 };
    else k = { label: razbor ? "Разбор урока" : "Урок", rank: razbor ? 1 : 0 };
    /* У занятия или домашки из двух листков часть — после номера. */
    if (part && (m[2] || m[4])) k.label += ", " + part[1].toLowerCase();
    k.base = m[1];
    k.num = num;
    k.part = part ? part[0] : 0;
    /* Цвет точки: урок и занятие — одно, домашка — другое, любой разбор — третье. */
    k.kind = razbor ? "r" : (m[4] ? "d" : "u");
    return k;
  }

  function tutoringGroups(list, docs) {
    var topics = {}, order = [];
    docs.forEach(function (d) {
      var k = kindOf(d.tex.replace(/\.tex$/, ""));
      if (!topics[k.base]) { topics[k.base] = []; order.push(k.base); }
      topics[k.base].push({ d: d, k: k });
    });
    function latest(base) {
      return topics[base].reduce(function (m, x) { return (x.d.date || "") > m ? x.d.date : m; }, "");
    }
    order.sort(function (a, b) { return latest(b).localeCompare(latest(a)) || a.localeCompare(b); });
    order.forEach(function (base) {
      var items = topics[base].sort(function (x, y) {
        return x.k.rank - y.k.rank || x.k.num - y.k.num || x.k.part - y.k.part;
      });
      var lesson = items.filter(function (x) { return x.k.rank === 0; })[0] || items[0];
      var day = shortDate(latest(base));
      /* «Комбинаторика: два правила, сочетания, дополнение» — тема и что
         в ней: до двоеточия названием, после — второй строкой. В одну строку
         такое название занимало на телефоне три. */
      var t = lesson.d.title.split(": ");
      var body = group(list, "tutoring:" + base, t[0],
                       files(items.length) + (day ? " · " + day : ""),
                       t.slice(1).join(": "));
      items.forEach(function (x) {
        row(body, pdfHref(x.d.pdf), x.k.label,
            { aside: shortDate(x.d.date), dot: "kind-" + x.k.kind, thumb: x.d.thumb });
      });
    });
  }

  function stageOf(n) {
    return Math.max(0, STAGES.indexOf(n.fm.stadiya || STAGES[0]));
  }

  /* Серия матцентра по имени листка: math/problem-sets/seriya-08.pdf — «Серия 8».
     Названия у самого файла нет, а таблица серий лежит в заметке, которую
     ради одной подписи пришлось бы грузить. */
  function seriesTitle(path) {
    var m = /^math\/problem-sets\/seriya-0*(\d+)\.pdf$/.exec(path);
    return m ? "Серия " + m[1] : "";
  }

  /* Всё, что открывается файлом: документы TeX с PDF и серии матцентра.
     Общий список для «Свежего» и поиска. */
  function fileItems() {
    var out = (DATA.tex || []).filter(function (d) { return d.pdf; }).map(function (d) {
      return { title: d.title, sub: docKind(d), href: pdfHref(d.pdf),
               color: docColor(d), date: d.date, thumb: d.thumb, key: d.tex };
    });
    DATA.files.forEach(function (f) {
      var t = seriesTitle(f.path);
      if (t) out.push({ title: t, sub: "Математика", href: pdfHref(f.path), thumb: f.thumb,
                        color: sectionColor("math"), date: f.date, key: fileName(f.path) });
    });
    return out;
  }

  /* «Актуальное» (до 2026-10-08 «Свежее», переименовал владелец) — пять последних изменённых файлов из всех разделов, наверху
     первой вкладки: открывая сайт, чаще всего ищут то, что появилось только
     что, — новую серию, новый листок. Заголовок тихий, без плашки: это
     полка, а не раздел, и плашек на вкладке и так пять. При равных датах
     порядок как в списках. */
  var FRESH = 5;

  function freshShelf(main) {
    var items = fileItems().filter(function (x) { return x.date; });
    items = items.map(function (x, i) { x.i = i; return x; }).sort(function (a, b) {
      return b.date.localeCompare(a.date) || a.i - b.i;
    }).slice(0, FRESH);
    if (!items.length) return;
    var shelf = panel(block(main, "Актуальное", "quiet"));
    items.forEach(function (x) {
      row(shelf, x.href, x.title,
          { sub: x.sub, aside: shortDate(x.date), color: x.color, thumb: x.thumb });
    });
  }

  function viewProekty(main) {
    /* Оглавление вкладки: блок и сколько в нём. Нажатие доводит до блока —
       на телефоне вкладка в несколько экранов, и листать к «Стилям» через
       весь зачёт незачем. Тихие пилюли без рамки: плашек на экране и так
       столько, сколько их терпит приём. */
    var toc = el("nav", "toc");
    toc.setAttribute("aria-label", "Блоки вкладки");
    main.appendChild(toc);
    function tocAdd(list, title, n) {
      var box = list.parentNode;
      var b = el("button", "toc-pill");
      b.type = "button";
      b.appendChild(icon(blockIcon(title)));
      b.appendChild(el("span", null, title));
      b.appendChild(el("span", "toc-n", String(n)));
      b.addEventListener("click", function () {
        var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
        box.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
      });
      toc.appendChild(b);
    }

    freshShelf(main);

    /* Анимации. Кроме названия — стадия производства: по списку должно быть
       видно, что снято, а что ещё только пишется. Дальше продвинутые — выше. */
    var anim = byVid("animatsiya").sort(function (a, b) {
      return stageOf(b) - stageOf(a) || a.title.localeCompare(b.title, "ru");
    });
    var list = block(main, "Анимации", "warm", anim.length);
    tocAdd(list, "Анимации", anim.length);
    channelPanel(list);
    /* Одной панелью строк: стадия — точкой её цвета и подписью под
       названием. У ролика с адресом видео (поле `video` карточки) строка
       ведёт прямо на видео, справа ▶ — за готовым роликом сюда и приходят;
       без адреса — в карточку проекта. */
    if (anim.length) {
      var reel = panel(list);
      anim.forEach(function (n) {
        var st = n.fm.stadiya || STAGES[0];
        var video = n.fm.video;
        row(reel, video || "#/n/" + encodeURI(n.path), n.title,
            { sub: st, dot: "st-" + stageOf(n), aside: video ? "▶" : "",
              label: video ? "Смотреть ролик: " + n.title : "" });
      });
    } else empty(list, "Роликов пока нет.");

    /* Разборы к роликам (tex/documents/channel/) — группой здесь же, под
       роликами: с 2026-11-30 (владелец) не в «Статьях». Новый разбор
       появится сам. */
    var razbory = (DATA.tex || []).filter(function (d) { return d.pdf && d.group === "channel"; });
    if (razbory.length) {
      var rme = noteAt("tex/documents/channel/README.md");
      var rb = group(list, "tex:channel", rme ? rme.title : "Разборы к роликам", files(razbory.length));
      razbory.forEach(function (d) {
        row(rb, pdfHref(d.pdf), d.title, { aside: shortDate(d.date), thumb: d.thumb });
      });
      if (rme) row(rb, "#/n/" + encodeURI(rme.path), "Как устроено", { aside: "→" })
        .classList.add("row-aux");
    }

    /* Сайты. Строка ведёт прямо на сайт (поле `ssylka`): за ним и приходят,
       а описание в заметке читают раз. У кондуитов под строкой сайта —
       строка редактора: писать туда может только владелец, и с главной
       сайта туда не попасть, она про это не знает. Без неё редактор стал бы
       недоступен совсем: прежде кнопка жила в заметке, а заметку теперь
       не открывают.

       С 2026-10-11 это полноценная строка, как у сайта (владелец: вместо
       тихой «Редактор ↗»): название — поле `redaktor_nazvanie` карточки,
       «Редактор кондуита кружка», значок — `redaktor_znachok`. У кондуита
       это его ромб, розовее и полый внутри. Нет полей — «Редактор: <сайт>»
       и плитка с карандашом. */
    var sites = byVid("sait");
    list = block(main, "Сайты", "cold", sites.length);
    tocAdd(list, "Сайты", sites.length);
    if (sites.length) {
      var web = panel(list);
      /* Значок сайта — его собственный, из поля `znachok` карточки: путь
         к картинке в хранилище, обычно копия фавикона (владелец, 2026-10-08:
         одинаковые глобусы у всех трёх сайтов не различались). Нет поля —
         глобус, как раньше. */
      sites.forEach(function (n) {
        var z = n.fm.znachok || "";
        row(web, n.fm.ssylka || "#/n/" + encodeURI(n.path), n.title,
            { sub: n.fm.repo || "", logo: /\.(svg|png|jpe?g|webp)$/i.test(z) ? z : "",
              icon: "globe" });
        if (n.fm.redaktor) {
          var rz = n.fm.redaktor_znachok || "";
          row(web, n.fm.redaktor, n.fm.redaktor_nazvanie || "Редактор: " + n.title,
              { logo: /\.(svg|png|jpe?g|webp)$/i.test(rz) ? rz : "", icon: "pencil" });
        }
      });
    } else empty(list, "Сайтов пока нет.");

    /* Документы TeX. Список берётся прямо из файлов: исходник и собранный PDF
       рядом. Группа документа — его папка: листки репетиторства — своим
       блоком, всё остальное — статьи. Документ без PDF здесь не показывается:
       открыть его нечем — это служебные ответы к листкам и всё, что выкладка
       не отдаёт наружу.

       Зачёта здесь нет с 2026-10-07: он прошёл, его документы — в архиве
       на сайте кружка, а выкладка их больше не отдаёт (EXCLUDE_DIRS
       в tools/publish.py).

       Тона блоков все разные — соседние плашки одного оттенка сливаются. */
    var docs = (DATA.tex || []).filter(function (d) { return d.pdf; });

    var tut = docs.filter(function (d) { return d.group === "tutoring"; });
    /* Карточки учеников (tutoring/students/) — своей группой после тем:
       открывают их реже листков. Новая карточка появится сама. */
    var pupils = DATA.notes.filter(function (n) { return n.folder === "tutoring/students"; })
      .sort(function (a, b) { return a.title.localeCompare(b.title, "ru"); });
    list = block(main, "Репетиторство", "moss", tut.length + pupils.length);
    tocAdd(list, "Репетиторство", tut.length + pupils.length);
    tutoringGroups(list, tut);
    if (pupils.length) {
      var who = group(list, "tutoring:ucheniki", "Ученики", String(pupils.length));
      pupils.forEach(function (n) {
        row(who, "#/n/" + encodeURI(n.path), n.title,
            { sub: [n.fm.klass ? n.fm.klass + " класс" : "", n.fm.tsel || ""]
                     .filter(Boolean).join(" · ") });
      });
    }
    if (!tut.length) empty(list, "Листков пока нет.");

    /* Статьи: документы из корня tex/documents/ — одной панелью строк,
       любая его подпапка — своей группой, с README вместо заголовка
       и строкой «как устроено» внутри. Новая подпапка появится без правки
       кода. Листки физики и ИИ сюда не идут — они на своих вкладках,
       разборы к роликам — в «Анимациях». Шпаргалок кружка ML
       (tex/documents/ml/) на сайте нет с 2026-11-30. */
    var rest = docs.filter(function (d) {
      return d.group !== "tutoring" && d.group !== "channel" && !isPhysics(d) && !isMl(d);
    });
    list = block(main, "Статьи", "rose", rest.length);
    tocAdd(list, "Статьи", rest.length);
    var loose = rest.filter(function (d) { return !d.group; });
    if (loose.length) {
      var shelf = panel(list);
      loose.forEach(function (d) {
        row(shelf, pdfHref(d.pdf), d.title, { aside: shortDate(d.date), thumb: d.thumb });
      });
    }
    var subs = [];
    rest.forEach(function (d) {
      if (d.group && subs.indexOf(d.group) < 0) subs.push(d.group);
    });
    subs.forEach(function (g) {
      var mine = rest.filter(function (d) { return d.group === g; });
      var readme = noteAt("tex/documents/" + g + "/README.md");
      var body = group(list, "tex:" + g, readme ? readme.title : g, files(mine.length));
      mine.forEach(function (d) {
        row(body, pdfHref(d.pdf), d.title, { aside: shortDate(d.date), thumb: d.thumb });
      });
      if (readme) row(body, "#/n/" + encodeURI(readme.path), "Как устроено", { aside: "→" })
        .classList.add("row-aux");
    });
    if (!rest.length) empty(list, "Статей пока нет.");

    /* Блок «Стили» с сайта снят (владелец, 2026-12-07): их читает только
       тот, кто правит оформление, а в списке работ они шум. Заметки стилей
       по-прежнему публикуются и открываются по ссылкам из карточек и поиском;
       вернуть блок — SHOW_STYLES ниже.

       Стили всех проектов — своим блоком в конце: это справочник,
       а не работы, и в списках работ он только мешался. Отбор по типу
       `style`, из какой бы папки заметка ни была: прежде каждый стиль лежал
       в конце своего проекта, путь был зашит, и вики-ссылка `[[style]]`
       вела не туда. Новый стиль появится здесь без правки кода; строка
       под названием — поле `kratko`. */
    var SHOW_STYLES = false;
    if (!SHOW_STYLES) return;
    var styles = DATA.notes
      .filter(function (n) { return n.fm.type === "style"; })
      .sort(function (a, b) { return a.title.localeCompare(b.title, "ru"); });
    list = block(main, "Стили", "slate", styles.length);
    tocAdd(list, "Стили", styles.length);
    if (styles.length) {
      var book = panel(list);
      styles.forEach(function (n) {
        row(book, "#/n/" + encodeURI(n.path), n.title, { sub: n.fm.kratko || "", icon: "palette" });
      });
    } else empty(list, "Стилей пока нет.");
  }

  /* ── вкладка «Роли» ──────────────────────────────────── */

  /* Своя вкладка, а не блок в конце «Проектов»: промпт копируют перед тем,
     как завести сессию, и искать его прокруткой чужого списка — ровно то,
     из-за чего он раньше и не находился. */
  function viewRoli(main) {
    var all = DATA.notes.filter(function (n) { return n.fm.type === "rol"; });
    var readme = all.filter(function (n) { return /README\.md$/.test(n.path); })[0];
    var roles = all.filter(function (n) { return n !== readme; }).sort(function (a, b) {
      return roleOrder(a) - roleOrder(b) || a.title.localeCompare(b.title, "ru");
    });
    var list = block(main, "Роли", "ans", roles.length);
    roles.forEach(function (n) { list.appendChild(roleCard(n)); });
    if (!roles.length) empty(list, "Ролей пока нет.");
    /* Как всем этим пользоваться — тихой строкой внизу, а не первой
       карточкой: читают это один раз, а промпты копируют каждый день. */
    if (readme) {
      row(panel(list), "#/n/" + encodeURI(readme.path), "Как устроены роли",
          { aside: "→" }).classList.add("row-aux");
    }
  }

  /* ── вкладка «Физика» ────────────────────────────────── */

  /* С октября 2026 физика ведётся листками, а не базой разборов и приёмов:
     прежние разборы и приёмы лежат в physics/arhiv/ и на сайт не идут.
     Наверху план обучения — заметки раздела с `type: plan`, — ниже листки
     блоками по подпапкам physics/sheets/. Четыре известные подпапки идут
     в своём порядке и со своими названиями; любая новая появится следом
     отдельным блоком, с заголовком из своего README или по имени папки. */

  var PHYS_GROUPS = [
    ["problem-sets", "Серии", "ans"],
    ["solutions", "Разборы", "moss"],
    ["experiment", "Эксперимент", "warm"],
    ["theory", "Теория", "cold"]
  ];

  function isPhysics(d) {
    return d.group === "physics" || String(d.group).indexOf("physics/") === 0;
  }

  /* Что засчитано по сериям — таблица «Сдача» в плане: номер серии, сколько
     в ней задач и засчитанные номера через запятую. Таблица ведётся при
     проверке решений, и полоска у новой серии появляется вместе с её
     строкой. Серия узнаётся по имени листка: set-02.tex — строка «2». */
  var PHYS_PLAN = "physics/plan.md";

  function physSeriesNo(d) {
    var m = /^set-0*(\d+)\.tex$/.exec(d.tex);
    return m ? m[1] : "";
  }

  /* Счёт, полоска и задачи кружками — как у серий матцентра, только
     дописываются в готовую карточку листка: обложка остаётся слева. */
  function physTally(card, r) {
    var total = parseInt(r[1], 10);
    if (!total) return;
    var on = (r[2] || "").split(/[\s,;]+/);
    var nums = [];
    for (var i = 1; i <= total; i++) nums.push(String(i));
    var done = nums.filter(function (n) { return on.indexOf(n) >= 0; }).length;

    var meta = el("div", "card-meta");
    meta.appendChild(el("span", "tag", done + " из " + total));
    card.querySelector(".card-top").appendChild(meta);
    var tally = el("div", "tally");
    tally.appendChild(progressBar(card, done, total));

    var marks = el("div", "marks");
    nums.forEach(function (n) {
      var yes = on.indexOf(n) >= 0;
      var m = el("span", "mark" + (yes ? " on" : ""), n);
      if (yes) m.title = "засчитана";
      marks.appendChild(m);
    });
    tally.appendChild(marks);
    (card.querySelector(".card-body") || card).appendChild(tally);
    card.classList.add("has-tally");
  }

  function physProgress(cards, src) {
    var rows = mdRows(src, "Серия");
    cards.forEach(function (c) {
      var r = rows.filter(function (r) { return r[0] === c.no; })[0];
      if (r) physTally(c.card, r);
    });
  }

  function viewPhysics(main) {
    var plan = DATA.notes.filter(function (n) {
      return n.folder === "physics" && n.fm.type === "plan";
    }).sort(function (a, b) { return a.title.localeCompare(b.title, "ru"); });
    var list = block(main, "План обучения", "sheet");
    plan.forEach(function (n) { list.appendChild(card(n, { note: n.fm.kratko || "" })); });
    if (!plan.length) empty(list, "Плана пока нет.");

    var docs = (DATA.tex || []).filter(isPhysics);
    var known = PHYS_GROUPS.map(function (g) { return g[0]; });
    var serii = [];

    PHYS_GROUPS.forEach(function (g) {
      var mine = docs.filter(function (d) { return d.group === "physics/" + g[0]; });
      list = block(main, g[1], g[2]);
      mine.forEach(function (d) {
        var box = list.appendChild(texCard(d));
        var c = box.querySelector(".card") || box;
        if (g[0] === "problem-sets" && physSeriesNo(d)) serii.push({ card: c, no: physSeriesNo(d) });
      });
      if (!mine.length) empty(list, "Листков пока нет.");
    });

    /* План обычно уже подтянут до перехода (pendingPath); не успел —
       полоски дорисуются, когда приедет. Не приехал — карточки без них. */
    if (SRC[PHYS_PLAN] != null) physProgress(serii, SRC[PHYS_PLAN]);
    else loadNote(PHYS_PLAN).then(function (src) { physProgress(serii, src); })
      .catch(function () {});

    var extra = [];
    docs.forEach(function (d) {
      var sub = d.group.replace(/^physics\/?/, "");
      if (known.indexOf(sub) < 0 && extra.indexOf(sub) < 0) extra.push(sub);
    });
    extra.forEach(function (sub) {
      var readme = noteAt("physics/sheets/" + (sub ? sub + "/" : "") + "README.md");
      list = block(main, readme ? readme.title : (sub || "Листки"), "slate");
      docs.filter(function (d) { return d.group.replace(/^physics\/?/, "") === sub; })
        .forEach(function (d) { list.appendChild(texCard(d)); });
    });
  }

  /* Металл плашек. С 2026-10-08 все плашки платиновые (владелец: «так будет
     стильнее»). До этого в тот же день металл раздавался по важности
     раздела — верхняя треть вкладки алмазная бирюза, средняя золото,
     нижняя платина; классы almaz и золото по умолчанию в стилях остались,
     чтобы к этому можно было вернуться правкой одной функции.

     Вызывается после того, как экран собран, — и после дозагрузки,
     если часть разделов приезжает позже. */
  function metals(main) {
    main.querySelectorAll(".block-head").forEach(function (h) {
      h.classList.remove("almaz");
      h.classList.add("plat");
    });
  }

  /* ── вкладка «Математика» ────────────────────────────── */

  /* С октября 2026 математика — серии матцентра и отметки о решённом, без
     разборов и приёмов (они в math/arhiv/ и на сайт не идут). Всё берётся из
     двух таблиц math/serii.md: «Прогресс» даёт наборы, даты и имя листка,
     «Задачи» — номера и отметки. Обе пишет синхронизация с кондуитом, поэтому
     новая серия появляется здесь сама. Свежая серия наверху: смотрят её. */

  var SERII = "math/serii.md";

  /* Строки таблицы, у которой первая колонка шапки называется `first`. */
  function mdRows(src, first) {
    var out = [], on = false;
    src.split("\n").forEach(function (line) {
      if (line.charAt(0) !== "|") { on = false; return; }
      var cells = line.replace(/^\||\|\s*$/g, "").split("|")
        .map(function (c) { return c.trim(); });
      if (cells[0] === first) { on = true; return; }
      if (on && !/^-+$/.test(cells[0])) out.push(cells);
    });
    return out;
  }

  function isExercise(t) { return /\(упр\)/.test(t[3] || ""); }

  /* Полоска решённого — та же доля, что «7 из 8» рядом, поэтому читалке
     экрана она не нужна. Общая у серий матцентра и серий по физике. */
  function progressBar(card, done, total) {
    var bar = el("div", "progress");
    bar.setAttribute("aria-hidden", "true");
    var fill = el("span");
    fill.style.width = Math.round(100 * done / total) + "%";
    /* Доля — для цвета: чем полнее, тем дальше по фиолетовой шкале от
       тёмного к розово-лиловому. В кубе: почти все серии решены на 3/4
       и больше, и при прямой шкале 6 из 8 и 8 из 8 сливались по цвету.
       Ставится на всю карточку: тем же оттенком красятся и решённые
       задачи (--prog в стилях). */
    card.style.setProperty("--p", Math.pow(done / total, 3).toFixed(3));
    bar.appendChild(fill);
    return bar;
  }

  /* Карточка набора: листок по нажатию, даты, счёт и задачи кружками.
     Решённая залита цветом раздела, упражнение обведено пунктиром. */
  function setCard(r, tasks) {
    var name = r[0], file = r[6];
    var path = file && file !== "—" ? "math/problem-sets/" + file : "";
    var sheet = path && DATA.files.filter(function (f) { return f.path === path; })[0];
    var has = !!sheet;
    /* С миниатюрой листка слева — серия узнаётся по первой странице. Всё
       остальное карточки уходит в тело справа от неё. */
    var card = el(has ? "a" : "div", "card" + (sheet && sheet.thumb ? " has-thumb" : ""));
    if (has) outward(card).href = pdfHref(path);
    card.style.setProperty("--sec", sectionColor("math"));
    var a = card;
    if (sheet && sheet.thumb) {
      card.appendChild(thumbImg(sheet.thumb, "card-thumb"));
      a = el("div", "card-body");
      card.appendChild(a);
    }

    var mine = tasks.filter(function (t) { return t[1] === name; });
    var counted = mine.filter(function (t) { return !isExercise(t); });
    var done = counted.filter(function (t) { return t[4] === "да"; }).length;

    var top = el("div", "card-top");
    top.appendChild(el("span", "card-title", name));
    var meta = el("div", "card-meta");
    meta.appendChild(el("span", "tag", done + " из " + counted.length));
    top.appendChild(meta);
    a.appendChild(top);

    if (counted.length) a.appendChild(progressBar(card, done, counted.length));

    var dates = [];
    if (r[4] && r[4] !== "—") dates.push("выдана " + r[4]);
    if (r[5] && r[5] !== "—") dates.push("занятие " + r[5]);
    if (dates.length) a.appendChild(el("div", "card-note", dates.join(" · ")));

    var marks = el("div", "marks");
    mine.forEach(function (t) {
      var on = t[4] === "да";
      var m = el("span", "mark" + (on ? " on" : "") + (isExercise(t) ? " ex" : ""),
        t[0].replace(/^\d+\./, ""));
      m.title = t[3].replace(/ \(упр\)$/, "") + (on ? " · решена" : "");
      marks.appendChild(m);
    });
    if (mine.length) a.appendChild(marks);
    return has ? withDownload(card, path) : card;
  }

  function fillMath(host, src) {
    var sets = mdRows(src, "Набор").filter(function (r) { return r[0].indexOf("**") !== 0; });
    var tasks = mdRows(src, "№");
    var series = sets.filter(function (r) { return /^Серия/.test(r[0]); }).reverse();

    var list = block(host, "Серии", "ans");
    series.forEach(function (r) { list.appendChild(setCard(r, tasks)); });
    if (!series.length) empty(list, "Серий пока нет.");

    /* Всё, что не серия, — гробарий и что появится ещё, — своим блоком. */
    sets.filter(function (r) { return !/^Серия/.test(r[0]); }).forEach(function (r) {
      block(host, r[0], "slate").appendChild(setCard(r, tasks));
    });
    /* таблица серий могла приехать позже отрисовки экрана — металл заново */
    metals(document.getElementById("main"));
  }

  function viewMath(main) {
    if (SRC[SERII] != null) return fillMath(main, SRC[SERII]);
    var host = el("div");
    main.appendChild(host);
    loadNote(SERII).then(function (src) { fillMath(host, src); }).catch(function () {
      empty(block(host, "Серии", "ans"), "Таблица серий не загрузилась.");
    });
  }

  /* ── интенсив — в начале вкладки «ИИ» ────────────────── */

  /* Интенсив к МЭ по ИИ (29.11–8.12.2026) — та же заметка, что раздел
     «Интенсив к МЭ» на сайте курса: ml/listki/intensive/README.md.
     Вступление — план, разделы «## день» — дни со ссылками на урок,
     задачи и файлы. Стоит первым во вкладке «ИИ», целиком, как заметка;
     с 29.11 отдельной вкладкой не был — владелец попросил во «ИИ». */
  var INTENSIV = "ml/listki/intensive/README.md";

  function fillIntensiv(host, src) {
    var box = el("article", "note");
    var body = el("div");
    renderMarkdown(stripFrontmatter(src), body);
    var h1 = body.querySelector("h1");
    box.appendChild(h1 || el("h1", null, "Интенсив к МЭ"));
    groupSections(body);
    box.appendChild(body);
    host.appendChild(box);
  }

  function viewIntensiv(main) {
    if (SRC[INTENSIV] != null) return fillIntensiv(main, SRC[INTENSIV]);
    var host = el("div");
    main.appendChild(host);
    loadNote(INTENSIV).then(function (src) { fillIntensiv(host, src); }).catch(function () {
      empty(block(host, "Интенсив к МЭ", "ans"), "План интенсива не загрузился.");
    });
  }

  /* ── вкладка «ИИ» ────────────────────────────────────── */

  /* Курс подготовки к ВсОШ по ИИ — тот же вид, что на его сайте
     (conduit-admin/vsosh-ii): наверху задачники, ниже листки теории.
     С 2026-10-23 задачи живут не сериями, а задачниками — длинными списками
     с метками; серий больше нет, и их блок снят. Задачники — из ml/kontest/,
     их разбирает tools/publish.py: сводка — в индексе, задачи — в
     data/treyly.json. Листки — из ml/listki/, блоками по подпапкам,
     как разделы на сайте курса (SECTIONS в .agent/meta/push-vsosh-ii.py):
     ml, math, python — в этом порядке и с этими названиями; любая новая
     подпапка появится следом отдельным блоком, с заголовком из своего
     README или по имени папки. Шпаргалки кружка (tex/documents/ml/) и конспекты
     отсюда сняты: шпаргалки — в «Статьях», заметки — в поиске. */

  var ML_GROUPS = [
    ["ml", "Машинное обучение", "cold"],
    ["math", "Математика", "warm"],
    ["python", "Python", "slate"]
  ];

  function isMl(d) {
    return d.group === "ml/listki" || String(d.group).indexOf("ml/listki/") === 0;
  }

  function mlSub(d) {
    return d.group.replace(/^ml\/listki\/?/, "");
  }

  /* Листок и то, что к нему, — `X` и `X-что-угодно` из одной подпапки, —
     одной раскрывающейся группой, как на сайте курса: урок и шпаргалка
     называются одинаково и различаются видом из поля «Название» PDF
     («Урок. Массивы в numpy» → «Урок»). Листок без пары — карточкой. */
  function mlBundles(list, docs) {
    var stems = docs.map(function (d) { return d.tex.replace(/\.tex$/, ""); });
    function root(s) {
      var best = s;
      stems.forEach(function (p) {
        if (s !== p && s.indexOf(p + "-") === 0 && p.length < best.length) best = p;
      });
      return best;
    }
    var sets = {}, order = [];
    docs.forEach(function (d, i) {
      var r = root(stems[i]);
      if (!sets[r]) { sets[r] = []; order.push(r); }
      sets[r].push({ d: d, stem: stems[i] });
    });
    order.forEach(function (r) {
      var items = sets[r];
      if (items.length === 1) { list.appendChild(texCard(items[0].d)); return; }
      items.sort(function (x, y) {
        return (x.stem === r ? 0 : 1) - (y.stem === r ? 0 : 1) || x.stem.localeCompare(y.stem);
      });
      var head = items[0].d;
      var day = items.reduce(function (m, x) { return (x.d.date || "") > m ? x.d.date : m; }, "");
      var body = group(list, "ml:" + mlSub(head) + ":" + r, head.title,
                       files(items.length) + (day ? " · " + shortDate(day) : ""));
      items.forEach(function (x) {
        if (!x.d.pdf) return;
        row(body, pdfHref(x.d.pdf), x.d.vid || x.d.title,
            { aside: shortDate(x.d.date), thumb: x.d.thumb });
      });
    });
  }

  /* Задачник на вкладке — строка: картинка задачника, название, число задач
     и метки. Нажатие открывает сам задачник здесь же, #/t/<задачник>. */
  function mlTrails(main) {
    var trails = DATA.treyly || [];
    if (!trails.length) return;
    var total = trails.reduce(function (n, t) { return n + t.n; }, 0);
    var body = panel(block(main, "Задачники", "ans", total));
    var rows = trails.map(function (t) {
      return row(body, "#/t/" + t.id, t.title, {
        sub: t.n + " " + plural(t.n, "задача", "задачи", "задач") +
             (t.metki.length ? " · " + t.metki.join(", ") : ""),
        aside: shortDate(t.date), thumb: t.thumb, color: sectionColor("ml")
      });
    });
    /* Сколько решено — дописывается в подпись, когда приедет заметка. */
    withResheno(function (res) {
      trails.forEach(function (t, i) {
        var k = Object.keys(res).filter(function (id) {
          return id.replace(/\d+$/, "") === t.id && res[id].ok;
        }).length;
        var sub = rows[i].querySelector(".row-sub");
        if (k && sub) sub.textContent += " · решено " + k;
      });
    });
  }

  /* С 30.11 по 3.12.2026 вкладка «ИИ» была планом интенсива и «Турами»,
     без блоков листков. С 3.12 — снова задачники (все четыре, «Туры»
     среди них) и теория, без плана (владелец: «Простыню текст про МЭ
     убери совсем, как и теорию под рукой»; «На лучезарности тоже»).
     План — viewIntensiv — не вызывается, но остаётся: вернуть — строкой
     в начале viewMl. ML_LISTKI = false снова снимет блоки листков. */
  var ML_LISTKI = true;

  function selectMl() {
    if (VIEW === "ml") return;
    VIEW = "ml";
    document.querySelectorAll(".tab").forEach(function (b) {
      b.setAttribute("aria-selected", String(b.dataset.view === "ml"));
    });
    moveThumb();
  }

  function mlDays(main) {
    var host = el("div");
    main.appendChild(host);
    host.setAttribute("aria-busy", "true");
    host.appendChild(el("div", "skel-head"));
    var course = "/vsosh-ii/";
    loadTrails().then(function (local) {
      course = local.kurs || course;
      return fetch(course + "data/index.json", {cache: "no-cache"})
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (index) {
          if (!index.days || !index.days.length) throw Error("Нет учебных дней");
          host.textContent = "";
          var list = block(host, "Учебные дни", "ans", index.days.length);
          index.days.forEach(function (day) {
            var body = panel(list);
            var title = "День " + day.number + " · " + day.title;
            var head = el("div", "day-head");
            if (day.thumb) {
              var img = el("img", "thumb row-thumb");
              img.src = course + day.thumb;
              img.alt = "";
              head.appendChild(img);
            }
            head.appendChild(el("h3", null, title));
            body.appendChild(head);
            var files = el("div", "day-files");
            function download(label, url, ext) {
              var a = el("a", "file-pill", label);
              a.href = course + url;
              a.download = day.file + "." + ext;
              a.setAttribute("aria-label", "Скачать " + label + " · " + title);
              files.appendChild(a);
            }
            download("Учебник PDF", day.pdf, "pdf");
            download("Блокнот IPYNB", day.notebook, "ipynb");
            body.appendChild(files);
            day.tasks.forEach(function (task) {
              var trail = local.treyly.find(function (t) {
                return t.zadachi.some(function (z) { return z.id === task.id; });
              });
              var url = trail ? "#/t/" + trail.id + "/" + task.id : course + "treyl.html#" + task.id;
              row(body, url, task.title, {aside: task.id, color: sectionColor("ml")});
            });
          });
          var kit = panel(block(host, "Проверка решений", "slate"));
          row(kit, course + index.kontest.href, index.kontest.title,
              {sub: index.kontest.kind, color: sectionColor("ml")}).download = "kontest.zip";
          kit.appendChild(el("p", "day-note", "Распакуй архив и положи оба файла дня рядом с kontest.py. Открой блокнот в Jupyter или PyCharm."));
          metals(host);
        });
    }).catch(function () {
      host.textContent = "";
      row(panel(block(host, "Учебные дни", "ans")), course + "#days",
          "Открыть на сайте курса", {sub: "Здесь список дней не загрузился."});
      metals(host);
    }).finally(function () { host.removeAttribute("aria-busy"); });
  }

  var mlPage = "days";
  function viewMl(main) {
    var nav = el("nav", "toc trail-switch");
    nav.setAttribute("aria-label", "Разделы курса");
    [["days", "По дням"], ["course", "Весь курс"]].forEach(function (item) {
      var a = el("a", "toc-pill", item[1]);
      a.href = "#/ml/" + item[0];
      if (item[0] === mlPage) a.setAttribute("aria-current", "page");
      nav.appendChild(a);
    });
    main.appendChild(nav);
    if (mlPage === "days") return mlDays(main);
    mlTrails(main);
    if (!ML_LISTKI) return;
    var docs = (DATA.tex || []).filter(isMl);
    var known = ML_GROUPS.map(function (g) { return g[0]; });

    ML_GROUPS.forEach(function (g) {
      var mine = docs.filter(function (d) { return mlSub(d) === g[0]; });
      var list = block(main, g[1], g[2]);
      mlBundles(list, mine);
      if (!mine.length) empty(list, "Листков пока нет.");
    });

    var extra = [];
    docs.forEach(function (d) {
      var sub = mlSub(d);
      if (known.indexOf(sub) < 0 && extra.indexOf(sub) < 0) extra.push(sub);
    });
    extra.forEach(function (sub) {
      var readme = noteAt("ml/listki/" + (sub ? sub + "/" : "") + "README.md");
      var list = block(main, readme ? readme.title : (sub || "Листки"), "slate");
      mlBundles(list, docs.filter(function (d) { return mlSub(d) === sub; }));
    });
  }

  /* ── задачник ───────────────────────────────────────────────

     Страница задачника — #/t/<задачник>, как treyl.html на сайте курса: пилюли
     задачников, метки-кнопки, задачи раскрывающимися карточками с условием,
     формулами и пунктами. Метка — #/t/ml/pandas, задача раскрыта —
     #/t/ml/ml17. Данные — data/treyly.json: его пишет tools/publish.py
     из условий задачников, а здесь он только показывается. Файлов задач
     на витрине нет — они ссылками на сайт курса. */
  var TRAILS = null;

  function loadTrails() {
    if (TRAILS) return Promise.resolve(TRAILS);
    return fetch("data/treyly.json" + V)
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) { TRAILS = d; return d; });
  }

  function isTrail(hash) {
    return hash.indexOf("#/t/") === 0;
  }

  /* Условие — тем же разбором, что заметки: формулы, код, таблицы. Пример
     к программе — блоки «```ввод» и «```вывод» подряд — встаёт парой под
     подписями, как на сайте курса. */
  function trailMd(src, cls) {
    var host = el("div", "tmd" + (cls ? " " + cls : ""));
    if (!window.marked) {
      host.appendChild(el("pre", null, src));
      return host;
    }
    renderMarkdown(src, host);
    host.querySelectorAll("pre > code.language-ввод").forEach(function (code) {
      var first = code.closest(".pre-wrap") || code.parentNode;
      var next = first.nextElementSibling;
      var box = el("div", "primer");
      first.parentNode.insertBefore(box, first);
      var left = el("div", "primer-col");
      left.appendChild(el("span", "primer-label", "Ввод"));
      left.appendChild(first);
      box.appendChild(left);
      if (next && next.querySelector("code.language-вывод")) {
        var right = el("div", "primer-col");
        right.appendChild(el("span", "primer-label", "Вывод"));
        right.appendChild(next);
        box.appendChild(right);
      }
    });
    return host;
  }

  function trailHash(t, tag) {
    return "#/t/" + t.id + (tag ? "/" + encodeURIComponent(tag) : "");
  }

  function taskCard(t, z, kurs) {
    var box = el("details", "group zad");
    box.id = z.id;
    var head = el("summary", "group-head");
    var name = el("span", "group-title");
    var top = el("span", "zad-top");
    top.appendChild(el("span", "zad-id", z.id));
    top.appendChild(el("span", null, z.title));
    name.appendChild(top);
    if (z.metki.length) name.appendChild(el("span", "group-sub", z.metki.join(" · ")));
    head.appendChild(name);
    head.appendChild(el("span", "chev"));
    box.appendChild(head);

    /* Тело рисуется при первом раскрытии: формулы задачника целиком сразу
       не нужны. */
    var filled = false;
    box.fill = function () {
      if (filled) return;
      filled = true;
      var body = el("div", "zad-body");
      if (z.body) body.appendChild(trailMd(z.body));
      if (z.chasti.length) {
        var ol = el("ol", "punkty");
        z.chasti.forEach(function (p) {
          var li = el("li", "punkt");
          li.appendChild(el("span", "punkt-bukva", p.bukva + ")"));
          var text = trailMd(p.md, "punkt-text");
          var code = el("code", "sdat", p.id);
          code.title = "так этот пункт сдаётся в kontest.py";
          var last = text.lastElementChild;
          (last && last.tagName === "P" ? last : text).appendChild(code);
          li.appendChild(text);
          ol.appendChild(li);
        });
        body.appendChild(ol);
      }
      if (z.files.length) {
        var files = el("div", "zad-files");
        files.appendChild(el("span", "zad-files-label", "Файлы"));
        z.files.forEach(function (f) {
          var a = el("a", "file-pill", f);
          if (kurs) {
            a.href = kurs + "data/treyly/" + t.id + "/" + z.id + "/" + encodeURIComponent(f);
            a.setAttribute("download", f);
          }
          files.appendChild(a);
        });
        body.appendChild(files);
      }
      box.appendChild(body);
      markParts(box);
    };
    box.addEventListener("toggle", function () {
      if (box.open) box.fill();
      remember("zad:" + z.id, box.open);
    });
    if (isOpen("zad:" + z.id)) { box.fill(); box.open = true; }
    return box;
  }

  /* Что решено в задачниках — заметка ml/resheno.md, таблица «Задача»: её
     переписывает из баллов проверки .claude/meta/sync-kontest.py
     в knowledge. Столбцы — задача, название, балл, максимум и засчитанные
     целиком пункты латиницей, как они сдаются. Нет заметки — задачники
     без отметок. */
  var ML_RESHENO = "ml/resheno.md";

  function withResheno(fn) {
    if (!noteAt(ML_RESHENO)) return;
    loadNote(ML_RESHENO).then(function (src) {
      var out = {};
      mdRows(src, "Задача").forEach(function (r) {
        out[r[0]] = { ball: r[2], max: r[3], ok: parseFloat(r[2]) >= parseFloat(r[3]),
                      parts: (r[4] || "").split(/\s+/) };
      });
      fn(out);
    }).catch(function () {});
  }

  /* Отметка в шапке задачи — кружок, как у задачи серии: решённая —
     «решена» фиолетовым, начатая — счёт тихой обводкой. Засчитанные
     пункты — их код сдачи цветом. Тело рисуется при раскрытии, поэтому
     пункты помечаются и отсюда, и из fill. */
  function markTask(box, r) {
    box.resheno = r;
    var head = box.querySelector(".group-head");
    head.insertBefore(el("span", "mark" + (r.ok ? " on" : ""),
      r.ok ? "решена" : r.ball + " из " + r.max), head.querySelector(".chev"));
    markParts(box);
  }

  function markParts(box) {
    var r = box.resheno;
    if (!r) return;
    box.querySelectorAll("code.sdat").forEach(function (c) {
      if (r.parts.indexOf(c.textContent.slice(-1)) >= 0) {
        c.classList.add("on");
        c.title = "засчитан";
      }
    });
  }

  function trailAbout(list, t, kurs) {
    var body = group(list, "treyl-o", "Как сдавать и что скачать");
    var text = el("div", "zad-body tmd-about");
    if (t.intro) text.appendChild(trailMd(t.intro));
    t.razdely.forEach(function (r) {
      text.appendChild(el("h3", "tmd-h", r.title));
      text.appendChild(trailMd(r.md));
    });
    text.appendChild(el("h3", "tmd-h", "Скачать"));
    var shelf = el("div", "tmd-rows");
    row(shelf, pdfHref(t.path), "Условия одним файлом", { sub: "usloviya.md", color: sectionColor("ml") })
      .setAttribute("download", "usloviya-" + t.id + ".md");
    if (kurs) {
      row(shelf, kurs + "data/kontest.zip", "Архив с проверкой",
          { sub: "kontest.zip — с сайта курса", color: sectionColor("ml") });
      row(shelf, kurs + "treyl.html#" + t.id, "Задачник на сайте курса",
          { sub: kurs.replace(/^https?:\/\//, "") + "treyl.html", color: sectionColor("ml") });
    }
    text.appendChild(shelf);
    body.appendChild(text);
  }

  function viewTrail(main, rest) {
    /* Задачник — часть вкладки «ИИ»: пришли по ссылке — подсвечена она,
       и «Назад» ведёт к ней, а не на первую вкладку. */
    selectMl();
    main.appendChild(backButton());
    var host = el("div");
    main.appendChild(host);
    var wait = el("div", "skeleton");
    wait.appendChild(el("span", "skel-head"));
    for (var k = 0; k < 3; k++) wait.appendChild(el("span", "skel-row"));
    host.appendChild(wait);
    loadTrails().then(function (data) {
      host.innerHTML = "";
      fillTrail(host, data, rest);
      metals(main);
    }).catch(function () {
      host.innerHTML = "";
      empty(host, "Задачники не загрузились.");
    });
  }

  function fillTrail(host, data, rest) {
    var trails = data.treyly || [];
    if (!trails.length) { empty(host, "Задачников пока нет."); return; }
    var parts = rest.split("/");
    var t = trails.filter(function (x) { return x.id === parts[0]; })[0] || trails[0];
    var more = decodeURIComponent(parts.slice(1).join("/"));
    var task = new RegExp("^" + t.id + "\\d+$").test(more) ? more : "";
    var known = t.metki.map(function (m) { return m.name; });
    var tag = !task && known.indexOf(more) >= 0 ? more : null;

    /* Пилюли задачников — оглавление: картинка задачника кружком, название
       и число задач медальоном. Выбранная — чёрная. */
    var nav = el("nav", "toc trail-switch");
    nav.setAttribute("aria-label", "Задачники");
    trails.forEach(function (x) {
      var a = el("a", "toc-pill");
      a.href = trailHash(x);
      var thumb = DATA.treyly.filter(function (s) { return s.id === x.id; })[0];
      if (thumb && thumb.thumb) {
        var img = el("img", "pill-img");
        img.src = thumb.thumb + V;
        img.alt = "";
        a.appendChild(img);
        a.classList.add("with-img");
      }
      a.appendChild(el("span", null, x.title));
      a.appendChild(el("span", "toc-n", String(x.zadachi.length)));
      if (x.id === t.id) a.setAttribute("aria-current", "page");
      nav.appendChild(a);
    });
    host.appendChild(nav);

    var list = block(host, t.title, "ans", t.zadachi.length);
    trailAbout(list, t, data.kurs);

    /* Метки — кнопки, одна выбрана или ни одной; число — сколько задач
       с меткой. «Раскрыть все» — у правого края той же строки. */
    var tools = el("div", "trail-tools");
    var chips = el("div", "trail-tags");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Метки");
    var buttons = [];
    function chip(label, n, value) {
      var b = el("button", "toc-pill sm");
      b.type = "button";
      b.appendChild(el("span", null, label));
      b.appendChild(el("span", "toc-n", String(n)));
      b.addEventListener("click", function () {
        tag = tag === value ? null : value;
        history.replaceState(null, "", trailHash(t, tag));
        lastHash = location.hash;
        apply();
      });
      buttons.push({ b: b, value: value });
      chips.appendChild(b);
    }
    chip("все", t.zadachi.length, null);
    t.metki.forEach(function (m) { chip(m.name, m.n, m.name); });
    tools.appendChild(chips);
    var toggle = el("button", "toc-pill sm trail-toggle");
    toggle.type = "button";
    var toggleText = el("span", null, "Раскрыть все");
    toggle.appendChild(toggleText);
    toggle.appendChild(el("span", "chev"));
    tools.appendChild(toggle);
    list.appendChild(tools);
    var opis = el("p", "tag-opis");
    list.appendChild(opis);

    var cards = t.zadachi.map(function (z) { return taskCard(t, z, data.kurs); });
    cards.forEach(function (c) { list.appendChild(c); });
    withResheno(function (res) {
      t.zadachi.forEach(function (z, i) { if (res[z.id]) markTask(cards[i], res[z.id]); });
    });

    function visible() { return cards.filter(function (c) { return !c.hidden; }); }

    function sync() {
      var vis = visible();
      var all = vis.length && vis.every(function (c) { return c.open; });
      toggleText.textContent = all ? "Свернуть все" : "Раскрыть все";
      toggle.setAttribute("aria-expanded", String(!!all));
    }

    function apply() {
      buttons.forEach(function (x) { x.b.setAttribute("aria-pressed", String(tag === x.value)); });
      var meta = t.metki.filter(function (m) { return m.name === tag; })[0];
      opis.textContent = "";
      if (meta) {
        opis.appendChild(el("strong", null, meta.name));
        /* Описание — строка markdown: в нём бывает код, `.npz`, `for`. */
        var rest = el("span");
        if (window.marked) renderInline(" — " + meta.opis, rest);
        else rest.textContent = " — " + meta.opis;
        opis.appendChild(rest);
      }
      opis.hidden = !meta;
      t.zadachi.forEach(function (z, i) {
        cards[i].hidden = !!tag && z.metki.indexOf(tag) < 0;
      });
      sync();
    }

    toggle.addEventListener("click", function () {
      var vis = visible();
      var open = !vis.every(function (c) { return c.open; });
      vis.forEach(function (c) {
        if (open) c.fill();
        c.open = open;
        remember("zad:" + c.id, open);
      });
      sync();
    });
    list.addEventListener("toggle", sync, true);
    apply();

    if (task) {
      var card = document.getElementById(task);
      if (card) {
        card.fill();
        card.open = true;
        setTimeout(function () { card.scrollIntoView({ block: "start" }); }, 0);
      }
    }
  }

  /* ── заметка ─────────────────────────────────────────── */

  var META = [["sbornik", ""], ["stadiya", ""], ["tema", ""], ["data", ""]];

  function viewNote(main, path) {
    var note = noteAt(path);
    if (!note) { main.appendChild(el("div", "empty", "Такой заметки нет.")); return; }

    main.appendChild(backButton());

    /* Ссылки наружу — отдельными кнопками: по самой карточке уходить со страницы
       нельзя, иначе описания не прочитать. Готовый ролик лежит не в репозитории,
       а на Диске или видеохостинге — сюда попадает только адрес.

       У кондуитов есть вторая страница, редактор: читать может кто угодно,
       а писать — только владелец репозитория, и попасть туда с главной нельзя,
       она про это не знает. Поле `redaktor` и есть тот адрес. */
    [["ssylka", "Открыть сайт ↗"],
     ["redaktor", (note.fm.redaktor_nazvanie || "Редактор") + " ↗"],
     ["video", "Смотреть ролик ↗"]].forEach(function (f) {
      var url = note.fm[f[0]];
      if (!url) return;
      var out = el("a", "ext", f[1]);
      out.href = url;
      out.target = "_blank";
      out.rel = "noopener";
      main.appendChild(out);
    });

    var box = el("article", "note");
    main.appendChild(box);

    var meta = el("div", "meta");
    META.forEach(function (f) {
      var v = note.fm[f[0]];
      if (v === undefined || v === null || v === "") return;
      meta.appendChild(el("span", "chip", f[1] + v));
    });
    /* Путь в knowledge — тоже поле шапки, по нему заметку ищут в репозитории. */
    meta.appendChild(el("span", "chip mono", note.fm.fail || note.path));

    function fill(src) {
      var body = el("div");
      renderMarkdown(stripFrontmatter(src), body);
      box.innerHTML = "";
      /* Заголовок берём из самого текста, если он там есть: дублировать его
         над заметкой значит показать одно и то же дважды. */
      var h1 = body.querySelector("h1");
      box.appendChild(h1 || el("h1", null, note.title));
      box.appendChild(meta);
      groupSections(body);
      box.appendChild(body);
      renderBacklinks(main, note);
    }

    /* Текст обычно уже лежит в памяти: его запросили до начала перехода.
       Тогда рисуем сразу, без единого кадра пустоты — даже каркас показать
       не успеваем, и его тут быть не должно. */
    if (SRC[path] != null) return fill(SRC[path]);

    /* Не успел приехать — значит, сеть медленная, и каркас уместен. */
    box.appendChild(el("h1", null, note.title));
    var wait = el("div", "skeleton");
    for (var k = 0; k < 4; k++) wait.appendChild(el("span", "skel-row"));
    box.appendChild(wait);

    loadNote(path).then(fill).catch(function () {
      box.innerHTML = "";
      box.appendChild(el("h1", null, note.title));
      box.appendChild(el("div", "empty", "Файл не открылся."));
    });
  }

  function renderBacklinks(main, note) {
    var from = BACK[note.path] || [];
    var notes = [];
    from.forEach(function (p) { var n = noteAt(p); if (n) notes.push(n); });
    if (!notes.length) return;

    var box = el("section", "backlinks");
    box.appendChild(el("h2", null, "Ссылаются сюда"));
    var list = el("div", "list");
    notes.forEach(function (n) { list.appendChild(card(n, {})); });
    box.appendChild(list);
    main.appendChild(box);
  }

  /* Страницы «о файле» больше нет: всё открывает файл сразу. Старый адрес
     #/f/… — из закладки или пересланной ссылки — ведёт прямо в PDF, а не
     в никуда. replace, а не переход: кнопка «назад» вернёт туда, откуда
     пришли, а не на этот промежуточный адрес. */
  function viewFile(main, path) {
    location.replace(pdfHref(path));
  }

  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    return b === 1 ? one : many;
  }

  function backButton() {
    /* На экране — только стрелка (стили), слово — для читалки экрана. */
    var b = el("a", "back", "Назад");
    b.href = "#/";
    return b;
  }

  function stripFrontmatter(src) {
    return src.replace(/^﻿?---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  }

  /* ── поиск ───────────────────────────────────────────────

     По названиям, а не по тексту: за полнотекстовым поиском пришлось бы
     держать индекс, а ищут обычно то, что помнят по имени, — «трёхчлен»,
     «серия 7», «инволюции». Поле над вкладками, потому что ищет по всем
     сразу; пока в нём что-то написано, вместо вкладки — найденное.

     Слова запроса должны найтись все, в любом порядке, в названии, подписи
     или имени файла; «ё» и «е» не различаются. Выше — то, что начинается
     с запроса, потом то, где он в названии, потом остальное. Каждый пункт
     ведёт туда же, куда и в своей вкладке: файл — в файл, сайт — на сайт. */
  var QUERY = "";
  var CORPUS = null;
  var FOUND_MAX = 60;

  var ROOT_LABEL = {
    "physics": "Физика", "math": "Математика", "ml": "ИИ",
    "manim": "Канал и ролики", "web": "Сайты", "tex": "TeX", "start": "Роли"
  };

  function norm(s) {
    return String(s || "").toLowerCase().replace(/ё/g, "е");
  }

  function noteHref(n) {
    /* Условия задачника — заметка, но читают их на странице задачника. */
    var trail = (DATA.treyly || []).filter(function (t) { return t.path === n.path; })[0];
    if (trail) return "#/t/" + trail.id;
    if (n.fm.vid === "sait" && n.fm.ssylka) return n.fm.ssylka;
    if (n.fm.vid === "animatsiya" && n.fm.video) return n.fm.video;
    return "#/n/" + encodeURI(n.path);
  }

  function noteKind(n) {
    if (n.fm.vid === "animatsiya") return "Ролик · " + (n.fm.stadiya || STAGES[0]);
    if (n.fm.vid === "sait") return "Сайт";
    if (n.fm.type === "rol") return "Роль";
    if (n.fm.type === "style") return "Стиль";
    return ROOT_LABEL[n.folder.split("/")[0]] || "Заметка";
  }

  function corpus() {
    if (CORPUS) return CORPUS;
    var all = fileItems().concat(DATA.notes.map(function (n) {
      return { title: n.title, sub: noteKind(n), href: noteHref(n),
               color: sectionColor(n.folder), key: fileName(n.path) };
    }));
    all.forEach(function (x, i) {
      x.i = i;
      x.t = norm(x.title);
      x.hay = norm(x.title + " " + x.sub + " " + x.key);
    });
    return (CORPUS = all);
  }

  function search(q) {
    var words = norm(q).split(/\s+/).filter(Boolean);
    var whole = words.join(" ");
    function rank(x) {
      if (x.t.indexOf(whole) === 0) return 0;
      return words.every(function (w) { return x.t.indexOf(w) >= 0; }) ? 1 : 2;
    }
    return corpus()
      .filter(function (x) { return words.every(function (w) { return x.hay.indexOf(w) >= 0; }); })
      .map(function (x) { return { x: x, r: rank(x) }; })
      .sort(function (a, b) { return a.r - b.r || a.x.i - b.x.i; })
      .map(function (p) { return p.x; });
  }

  function viewSearch(main) {
    var found = search(QUERY);
    var list = block(main, "Найдено", "quiet", found.length);
    if (!found.length) { empty(list, "Ничего не нашлось."); return; }
    var shelf = panel(list);
    found.slice(0, FOUND_MAX).forEach(function (x) {
      row(shelf, x.href, x.title,
          { sub: x.sub, aside: shortDate(x.date), color: x.color, thumb: x.thumb });
    });
    if (found.length > FOUND_MAX) {
      list.appendChild(el("div", "empty", "Показаны первые " + FOUND_MAX + " — уточните запрос."));
    }
  }

  /* Набор в поле перерисовывает экран сразу, без перехода: движение на каждую
     букву читалось бы как мигание. */
  function showSearch() {
    var main = document.getElementById("main");
    main.innerHTML = "";
    if (QUERY) { viewSearch(main); metals(main); }
    else paint();
  }

  /* Сброс без перерисовки — когда дальше всё равно будет переход. */
  function dropSearch() {
    QUERY = "";
    var input = document.getElementById("search");
    if (input) input.value = "";
  }

  function bindSearch() {
    var form = document.getElementById("search-form");
    var input = document.getElementById("search");
    if (!form || !input) return;
    input.addEventListener("input", function () {
      var q = input.value.trim();
      if (q === QUERY) return;
      QUERY = q;
      showSearch();
    });
    /* Enter — первое найденное: чаще всего за ним и пришли. */
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var first = document.querySelector("#main .row");
      if (QUERY && first) first.click();
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && input.value) {
        dropSearch();
        showSearch();
      }
    });
    /* Ссылка на тот же адрес, где уже стоим, — название сайта или найденная
       заметка, открытая под полем, — перехода не вызывает, и найденное
       осталось бы на экране. Сбрасываем его сами. */
    document.addEventListener("click", function (e) {
      if (!QUERY) return;
      var a = e.target.closest && e.target.closest("a[href^='#']");
      if (!a) return;
      var href = a.getAttribute("href");
      if (href === location.hash || (href === "#/" && !location.hash)) {
        dropSearch();
        showSearch();
      }
    });
  }

  /* ── указатель вкладок ───────────────────────────────── */

  /* Указатель один на всю полосу и переезжает с вкладки на вкладку. Положение
     берётся по месту самой вкладки, поэтому верно при любой ширине экрана
     и любой длине подписей. Координата — в системе содержимого полосы, вместе
     с её прокруткой, чтобы указатель ехал заодно с ней. */
  var thumbReady = false;

  function moveThumb() {
    var tabs = document.querySelector(".tabs");
    if (!tabs) return;
    var active = tabs.querySelector('.tab[aria-selected="true"]');
    if (!active) return;

    var t = tabs.getBoundingClientRect();
    var a = active.getBoundingClientRect();
    var edge = parseFloat(getComputedStyle(tabs).borderLeftWidth) || 0;

    if (!thumbReady) tabs.classList.add("no-anim");
    tabs.style.setProperty("--thumb-x", (a.left - t.left - edge + tabs.scrollLeft) + "px");
    tabs.style.setProperty("--thumb-w", a.width + "px");
    if (!thumbReady) {
      void tabs.offsetWidth;
      tabs.classList.remove("no-anim");
      thumbReady = true;
    }

    /* Вкладок может быть больше, чем помещается: подвозим выбранную к краю,
       чтобы указатель не уезжал за пределы видимого. */
    var pad = 12;
    if (a.left < t.left + pad) {
      tabs.scrollBy({ left: a.left - t.left - pad - 8, behavior: "smooth" });
    } else if (a.right > t.right - pad) {
      tabs.scrollBy({ left: a.right - t.right + pad + 8, behavior: "smooth" });
    }
  }

  /* ── смена экрана ────────────────────────────────────── */

  /* Текст заметок держим в памяти: второй раз к той же заметке — уже без сети. */
  var SRC = {};

  function loadNote(path) {
    if (SRC[path] != null) return Promise.resolve(SRC[path]);
    return fetch("data/notes/" + encodeURI(path) + V)
      .then(function (r) { return r.ok ? r.text() : Promise.reject(r.status); })
      .then(function (t) { SRC[path] = t; return t; });
  }

  /* Вкладки «Математика» и «Физика» тоже читают заметку — таблицы серий
     и план со сдачей, и её стоит подтянуть заранее так же, как открываемую
     заметку. */
  function pendingPath() {
    var hash = decodeURI(location.hash.replace(/^#/, ""));
    if (hash.indexOf("/n/") === 0) return hash.slice(3);
    if (isDetail(location.hash)) return "";
    return VIEW === "math" ? SERII : (VIEW === "physics" ? PHYS_PLAN : "");
  }

  /* Файл заметки запрашивается ДО подмены экрана: пока он едет, на экране
     остаётся прежнее содержимое, и новое появляется уже с готовым текстом.
     Ждём не дольше четверти секунды: на медленной сети честнее показать
     каркас, чем держать старый экран. */
  function swap(mode) {
    var path = pendingPath();
    /* Задачник ждёт так же, как заметка: его задачи — отдельный файл. */
    var ready = path
      ? Promise.race([loadNote(path).catch(function () {}), after(250)])
      : (isTrail(location.hash)
        ? Promise.race([loadTrails().catch(function () {}), after(250)])
        : Promise.resolve());
    ready.then(runSwap);
  }

  function after(ms) {
    return new Promise(function (ok) { setTimeout(ok, ms); });
  }

  /* Экран меняется сразу, без ухода и прихода — как на кондуите кружка
     (владелец, 2026-12-07): движение целого экрана делало сайт тяжелее. */
  function runSwap() {
    window.scrollTo(0, 0);
    paint();
  }

  /* ── отрисовка и маршруты ────────────────────────────── */

  function paint() {
    var main = document.getElementById("main");
    paintView(main);
    metals(main);
  }

  function paintView(main) {
    main.innerHTML = "";
    var hash = decodeURI(location.hash.replace(/^#/, ""));

    if (QUERY) return viewSearch(main);
    if (hash === "/ml/days" || hash === "/ml/course") {
      selectMl();
      mlPage = hash.slice(4);
      return viewMl(main);
    }
    if (hash.indexOf("/n/") === 0) return viewNote(main, hash.slice(3));
    if (hash.indexOf("/f/") === 0) return viewFile(main, hash.slice(3));
    if (hash.indexOf("/t/") === 0) return viewTrail(main, hash.slice(3));

    if (VIEW === "physics") return viewPhysics(main);
    if (VIEW === "math") return viewMath(main);
    if (VIEW === "ml") return viewMl(main);
    if (VIEW === "start") return viewRoli(main);
    return viewProekty(main);
  }

  function isDetail(hash) {
    return hash.indexOf("#/n/") === 0 || hash.indexOf("#/f/") === 0 || isTrail(hash);
  }

  var lastHash = location.hash;

  /* Пустой хеш и «#/» — один и тот же адрес, главная. Сайт открывают по
     адресу без хеша; первое нажатие на знак меняет "" на "#/", и браузер
     шлёт hashchange. Без этой проверки страница гасла и рисовалась заново,
     будто перезагрузилась, а следующие нажатия уже ничего не делали:
     хеш оставался прежним (2026-10-13). */
  function sameRoute(a, b) {
    function norm(h) { return h === "" || h === "#" ? "#/" : h; }
    return norm(a) === norm(b);
  }

  function onHashChange() {
    var prev = lastHash;
    var was = isDetail(prev), now = isDetail(location.hash);
    lastHash = location.hash;
    if (sameRoute(prev, location.hash)) return;
    /* Переход из найденного — выбор сделан, поле больше не нужно. */
    dropSearch();
    swap(now && !was ? "open" : (!now && was ? "back" : "tab"));
  }

  function bindTabs() {
    document.getElementById("tabs").addEventListener("click", function (e) {
      var btn = e.target.closest(".tab");
      if (!btn) return;
      /* Нажатие на вкладку убирает найденное. Если она и так выбрана,
         только это и нужно сделать — вернуть её содержимое. */
      var searching = !!QUERY;
      dropSearch();
      if (btn.getAttribute("aria-selected") === "true") {
        if (searching) swap("tab");
        return;
      }
      VIEW = btn.dataset.view;
      document.querySelectorAll(".tab").forEach(function (t) {
        t.setAttribute("aria-selected", String(t === btn));
      });
      moveThumb();
      /* Смена вкладки из карточки возвращает в список: адрес меняется, и всё
         остальное доделает обработчик хеша. */
      if (VIEW === "ml") { location.hash = "#/ml/" + mlPage; return; }
      if (isDetail(location.hash) || location.hash.indexOf("#/ml/") === 0) { location.hash = "#/"; return; }
      swap("tab");
    });
  }

  /* Отклик на нажатие — как на кондуите кружка: контур кнопки на миг
     желтеет, сама кнопка не двигается. Сжатия и подсветки строк больше нет.

     Жёлтый контур — по нажатию, а не по касанию: пока палец лежит на кнопке,
     ничего не горит; увёл палец или начал прокрутку — нажатия не было,
     и контура тоже. Слушатель стоит на перехвате, раньше обработчика самой
     кнопки: тот может перерисовать страницу, и мерить стало бы нечего. */
  var STROKED = ".toc-pill, button.copy, a.dl, a.file-pill, a.ext";
  /* Строка и карточка с файлом целиком не отзываются: золотое кольцо
     встаёт на их круглой кнопке «Скачать» справа. */
  var WITH_DL = ".row-box > a.row, .doc-box > a.card";

  function enableTapFeedback() {
    /* Знак вспыхивает лучами по касанию — это его собственный отклик. */
    document.addEventListener("pointerdown", function (e) {
      var node = e.target.closest && e.target.closest(".brand");
      if (!node) return;
      node.classList.remove("tap");
      void node.offsetWidth;      // перезапуск на повторном касании
      node.classList.add("tap");
    }, { passive: true });

    document.addEventListener("click", function (e) {
      if (!e.target.closest) return;
      var node = e.target.closest(STROKED);
      if (!node) {
        var wide = e.target.closest(WITH_DL);
        node = wide && wide.parentNode.querySelector(":scope > .dl");
      }
      if (node && !node.disabled) stroke(node);
    }, true);
  }

  function stroke(node) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var r = node.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var cs = getComputedStyle(node);
    var fx = document.createElement("i");
    fx.className = "stroke-fx";
    // на полпикселя шире кнопки: иначе из-под золота видна кромка её обводки
    var pad = .5;
    fx.style.left = (r.left + window.scrollX - pad) + "px";
    fx.style.top = (r.top + window.scrollY - pad) + "px";
    fx.style.width = (r.width + 2 * pad) + "px";
    fx.style.height = (r.height + 2 * pad) + "px";
    fx.style.borderRadius = "calc(" + cs.borderRadius.split(" ")[0] + " + " + pad + "px)";
    fx.addEventListener("animationend", function () { fx.remove(); });
    // вкладка в фоне анимаций не играет, и событие не придёт: убираем по времени
    setTimeout(function () { fx.remove(); }, 900);
    document.body.appendChild(fx);
  }

  /* Смена темы — нажатием на знак. Тему до отрисовки уже поставил скрипт
     в <head> — меткой data-theme на <html>; здесь её только меняют. Нажатие
     запоминает выбор, и дальше он важнее системы; пока выбора нет, тема идёт
     за системой и на лету. Устройство то же, что на кондуите кружка.

     Ключ общий для сайтов владельца, а не свой у витрины: все они живут
     на одном адресе conduit-admin.github.io, localStorage у них общий,
     и ночь, включённая на одном, включена на всех. Тот же ключ читает
     скрипт в <head>. */
  var THEME_KEY = "conduit-admin:theme";

  /* site-theme:start */
  function enableThemeSwitch(selector) {
    var btn = document.querySelector(selector);
    if (!btn) return;
    var root = document.documentElement;
    var meta = document.querySelector('meta[name="theme-color"]');
    var media = window.matchMedia("(prefers-color-scheme: dark)");

    function saved() {
      try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
    }

    function show(theme) {
      root.setAttribute("data-theme", theme);
      if (meta) meta.content = theme === "dark" ? "#000000" : "#FFFFFF";
      btn.setAttribute("aria-pressed", String(theme === "dark"));
    }

    show(root.getAttribute("data-theme") === "dark" ? "dark" : "light");

    function reduced() {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    /* Новая тема раскрывается кругом из центра знака: браузер снимает кадр
       «до», ставит тему, и новый кадр открывается окружностью, пока не
       накроет экран. Где такого перехода нет или движение выключено
       в системе, тема меняется сразу.

       Центр и радиус считаются в координатах кадра, а не окна: на телефоне
       кадр больше окна — захватывает место под строкой адреса. Поэтому знак
       на время перехода снимается отдельным слоем: его место в кадре —
       точный центр круга, размер кадра даёт радиус. */
    var CIRCLE_MS = 550;
    var active = null;
    var wanted = root.getAttribute("data-theme");

    function switchTo(theme) {
      wanted = theme;
      // При повторном нажатии завершаем начатый круг. Даже если
      // снимок ещё не готов, его обработчик применит последний выбор.
      if (active) {
        active.skipTransition();
        show(wanted);
        return;
      }
      if (!document.startViewTransition || reduced()) { show(theme); return; }
      btn.style.viewTransitionName = "theme-origin";
      var vt = active = document.startViewTransition(function () {
        root.setAttribute("data-theme-changing", "");
        show(wanted);
      });
      vt.ready.then(function () {
        var c = circleFrom();
        var at = "px at " + c.x + "px " + c.y + "px)";
        root.animate(
          { clipPath: ["circle(0" + at, "circle(" + c.r + at] },
          { duration: CIRCLE_MS, easing: "cubic-bezier(.4, 0, .2, 1)",
            pseudoElement: "::view-transition-new(root)" });
      }).catch(function () { /* переход прерван — тема уже стоит */ });
      vt.finished.then(finish, finish);
    }

    function finish() {
      active = null;
      btn.style.viewTransitionName = "";
      root.removeAttribute("data-theme-changing");
    }

    function circleFrom() {
      var mark = getComputedStyle(root, "::view-transition-group(theme-origin)");
      var frame = getComputedStyle(root, "::view-transition-group(root)");
      var m = /matrix\(([^)]+)\)/.exec(mark.transform);
      var w = parseFloat(mark.width), h = parseFloat(mark.height);
      var W = parseFloat(frame.width), H = parseFloat(frame.height);
      var x, y;
      if (m && w && h) {
        var p = m[1].split(",");
        x = parseFloat(p[4]) + w / 2;
        y = parseFloat(p[5]) + h / 2;
      } else {
        var b = btn.getBoundingClientRect();
        x = b.left + b.width / 2;
        y = b.top + b.height / 2;
      }
      if (!W || !H) {
        W = window.innerWidth;
        H = Math.max(window.innerHeight, screen.height || 0);
      }
      var r = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
      return { x: x, y: y, r: Math.ceil(r) + 2 };
    }

    btn.addEventListener("click", function () {
      var next = wanted === "dark" ? "light" : "dark";
      try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
      switchTo(next);
    });

    function follow(e) {
      var s = saved();
      if (s === "light" || s === "dark") return;
      wanted = e.matches ? "dark" : "light";
      show(wanted);
    }
    if (media.addEventListener) media.addEventListener("change", follow);
    else if (media.addListener) media.addListener(follow);
  }
  /* site-theme:end */

  /* Полоса вкладок прилипла к верху окна — ей ставится класс stuck, и она
     закрывает то, что под неё заезжает (стили, .tabs.stuck). */
  function watchStuck() {
    var tabs = document.getElementById("tabs");
    if (!tabs) return;
    var check = function () {
      tabs.classList.toggle("stuck", window.scrollY > 0 && tabs.getBoundingClientRect().top <= 0.5);
    };
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    check();
  }

  /* Знак в шапке есть сразу, данных он не ждёт: тема должна переключаться
     и тогда, когда индекс ещё едет или не приехал вовсе. */
  function early() { enableThemeSwitch(".brand"); watchStuck(); }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", early);
  } else {
    early();
  }

  /* ── запуск ──────────────────────────────────────────── */

  /* Если страница пришла из кэша, а данные уже новее — перезагружаемся по адресу
     с новой меткой: тот же кэш по нему промахнётся и отдаст свежий HTML. Метка
     в адресе заодно защищает от петли: второй раз условие не сработает. */
  function checkStale(config) {
    var meta = document.querySelector('meta[name="build"]');
    var page = meta ? meta.content : null;
    var fresh = config.build;
    if (!page || !fresh || page === fresh) return false;
    if (new URLSearchParams(location.search).get("b") === fresh) return false;
    location.replace(location.pathname + "?b=" + fresh + location.hash);
    return true;
  }

  function indexAll() {
    DATA.notes.forEach(function (n) {
      var slug = fileName(n.path).replace(/\.md$/, "");
      /* При совпадении имён выигрывает более короткий путь: правило то же, что
         и в вики-ссылках — имя разрешается в ближайший подходящий файл. */
      if (!BY_SLUG[slug] || n.path.length < BY_SLUG[slug].path.length) BY_SLUG[slug] = n;
    });
    /* Приложенные файлы — отдельным списком: заметка с тем же именем всегда
       выигрывает, потому что читают её, а файл к ней приложен. */
    (DATA.files || []).forEach(function (f) {
      var slug = fileName(f.path).replace(/\.[^.]+$/, "");
      if (!BY_FILE[slug] || f.path.length < BY_FILE[slug].path.length) BY_FILE[slug] = f;
    });
    (DATA.tex || []).forEach(function (d) { if (d.pdf) DOC_BY_PDF[d.pdf] = d; });
    DATA.notes.forEach(function (n) {
      (n.links || []).forEach(function (name) {
        var target = BY_SLUG[name];
        if (!target || target.path === n.path) return;
        (BACK[target.path] = BACK[target.path] || []).push(n.path);
      });
    });
  }

  /* Порядок нарочно последовательный, а не Promise.all. Конфиг — единственное,
     что берётся мимо кэша; из него приходит метка сборки, и всё остальное
     запрашивается уже с меткой в адресе. Промах кэша тогда обеспечен самим
     адресом, а не просьбой к браузеру: просьбу он вправе истолковать по-своему,
     и первая же проверка это показала — индекс пришёл старым при свежей метке. */
  fetch("data/config.json", { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (cfg) {
      CFG = cfg;
      if (checkStale(CFG)) return null;
      V = "?v=" + (CFG.build || "0");
      return fetch("data/index.json" + V).then(function (r) { return r.json(); });
    })
    .then(function (idx) {
      if (!idx) return;
      DATA = idx;
      DATA.notes = DATA.notes || [];
      DATA.files = DATA.files || [];
      DATA.tex = DATA.tex || [];
      indexAll();
      bindTabs();
      bindSearch();
      enableTapFeedback();
      window.addEventListener("hashchange", onHashChange);
      /* При повороте экрана вкладки меняют ширину — указатель должен успеть. */
      window.addEventListener("resize", moveThumb);
      paint();
      moveThumb();
      /* Пока своя гарнитура не пришла, подписи набраны запасной и меряются
         короче: указатель встал бы уже вкладки и обрезал бы ей текст. */
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(moveThumb);
    })
    .catch(function () {
      document.getElementById("main").appendChild(
        el("div", "empty", "Данные не загрузились.")
      );
    });
})();
