# -*- coding: utf-8 -*-
"""Собирает витрину: копирует человеческую зону knowledge в data/ и пишет индекс.

Поток строго в одну сторону: knowledge → memory. Здесь ничего не правится руками,
всё содержимое data/notes перезаписывается при каждом запуске.

    python tools/publish.py [путь-до-knowledge]

Что публикуется, задано белым списком, а не чёрным. Это принципиально: при чёрном
списке новая папка в knowledge уезжает наружу молча, а забыть добавить строку
в белый список — значит всего лишь не опубликовать её.
"""
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import sys
from datetime import datetime

# Консоль здесь в кодировке Windows: без этого русский вывод в лучшем случае
# нечитаем, а в худшем роняет скрипт с UnicodeEncodeError.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = pathlib.Path(__file__).resolve().parent.parent
KNOWLEDGE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1
                         else r"C:\Users\Admin\Desktop\knowledge")

# Белый список: что вообще может уехать наружу.
# Шаблоны идут вглубь нарочно. Плоский список уже подвёл однажды: зачётные работы
# переехали в `tex/documents/exam/`, и три опубликованных документа молча
# исчезли с сайта — шаблон смотрел только в саму `documents`.
#
# Правило теперь такое: раздел перечисляется здесь один раз и целиком, а новая
# подпапка внутри него работает сама, без единой правки кода. Новый раздел
# верхнего уровня по-прежнему требует строки — это и есть остаток защиты
# от того, чтобы что-то уехало наружу молча.
INCLUDE = [
    "physics/**/*.md",
    # с октября 2026 физика ведётся листками: серии, разборы к ним, эксперимент,
    # теория — PDF из подпапок `physics/sheets/`, вкладка «Физика»
    "physics/sheets/**/*.pdf",
    "math/**/*.md",
    "math/**/*.pdf",
    "ml/**/*.md",
    # с октября 2026 вкладка «ИИ» — листки подготовки к ВсОШ по ИИ, как
    # у физики: серии и теория — PDF из подпапок `ml/listki/`
    "ml/listki/**/*.pdf",
    "manim/**/*.md",
    "web/**/*.md",
    "tex/**/*.md",
    "tex/**/*.pdf",
    # из репетиторства наружу идут собранные листки — проект «Репетиторство»
    # во вкладке проектов; markdown оттуда см. PRIVATE_MD
    "tutoring/listki/*.pdf",
    # и карточки учеников — группой «Ученики» в том же блоке, целиком и с именем:
    # решение владельца 2026-10-11, взамен прежнего «наружу только листки»
    "tutoring/students/*.md",
    # промпты сессий по ролям: за ними лезут с телефона, поэтому они на витрине,
    # а не в служебной зоне — туда публикация не заглядывает по правилу точки
    "start/**/*.md",
    "assets/**/*",
]

# algo/ наружу не идёт: это архив решённого, а не то, что читают с телефона.
#
# Условия серий матцентра (math/problem-sets/) с октября 2026 идут наружу — вкладка
# «Математика»: те же листки и так открыты на кондуите кружка.

# Не публикуется намеренно. Список нужен не только сборке: без него отчёт о том,
# что не попало на сайт, каждый раз показывал бы одни и те же семь строк — а
# предупреждение, которое горит всегда, читать перестают. Здесь всё, про что уже
# решено «наружу не идёт», и тогда непустой отчёт означает настоящую пропажу.
EXCLUDE_DIRS = (
    "tex/drafts",         # черновики, вытесненные чистовиком
    "tex/notes",          # планы работ, а не работы
    "tex/reference",      # чужие материалы, см. EXCLUDE
    "templates",          # заготовки для новых заметок, читать их незачем
    "publish",            # как устроена публикация — служебное
    "algo",               # архив решённого
    "math/arhiv",         # разборы и приёмы по прежней схеме, до 2026-10-02
    "physics/arhiv",      # разборы и приёмы по прежней схеме, до 2026-10-01
    "tutoring/lessons", # планы и отчёты занятий — про конкретного ученика
    "tutoring/olympiads", # разбор формата олимпиады — рабочие заметки
    "school",             # школьные бумаги на печать, не для чтения с экрана
    "lichnoe",            # питание, тренировки, сон — личное, с 2026-10-20
    # Зачёт 26.09.2026 прошёл; его документы живут в архиве на сайте кружка
    # (conduit-city-26, собирает .claude/meta/push-zachet.py), здесь их больше
    # не выкладываем — владелец, 2026-10-07. Вернуть — убрать эту строку.
    "tex/documents/exam",
)

# Папки, из которых наружу идут только PDF: их markdown — рабочие записи
# (методика, курс, диагностика в `-otvety.md`), а не то, что читают с сайта.
PRIVATE_MD = (
    "tutoring",
)

# Подпапки PRIVATE_MD, чей markdown всё же идёт наружу. Карточки учеников —
# с 2026-10-11 по решению владельца; планы занятий из lessons/ закрыты.
PUBLIC_MD = (
    "tutoring/students",
)

# Файл с таким суффиксом в имени не публикуется ни в каком виде: это ответы
# и диагностика для преподавателя, даже если однажды соберутся в PDF.
PRIVATE_SUFFIX = (
    "-otvety",
)

# Изъятия внутри белого списка — по конкретной причине у каждого.
EXCLUDE = {
    # Конспект в соавторстве: публикация делает публичной и чужую часть.
    # Снять запрет можно только после разговора с соавтором.
    "tex/reference/veroyatnost.pdf",
    # README самого репозитория — про его устройство, а не про знания.
    "README.md",
    # Сам сборник — изданная книга под копирайтом МЦНМО. В приватном репозитории
    # она лежит для личной работы, на публичный сайт ей нельзя.
    "physics/problem-book.pdf",
    # Кондуит смены: владелец убрал его из «Сайтов» (2026-10-08), там
    # остался только кондуит кружка. Карточка в knowledge остаётся.
    "web/projects/conduit-26.md",
}

# Старые листки репетиторства, набранные на A4 до стандарта A5 (06.10.2026):
# владелец убрал их с сайта 2026-10-08 — «они старые». Файлы в knowledge
# остаются как референс, наружу не идёт ни один файл этих тем. Тема — начало
# имени файла в tutoring/listki/. «Сравнения по модулю» сюда не входят:
# их перевели на A5 и оставили на сайте.
ARHIV_LISTKI = (
    "kombinatorika",
    "parametr",
    "planimetriya",
    "probnoe-",
)

# Листки, которые не использовались на занятиях последнюю неделю: владелец
# снял их с сайта 2026-11-30 — «всё, что не использовалось последнюю неделю».
# Имена точные, без расширения, а не начала: у одной темы часть файлов в ходу
# (`stereometriya`), часть снята (`stereometriya-baza`). Файлы в knowledge
# остаются; вернуть листок на сайт — убрать его строку.
SNYATYE_LISTKI = frozenset((
    "bayes-i-nezavisimost", "bayes-i-nezavisimost-razbor",
    "diagnostika-fizika-10", "diagnostika-fizika-10-razbor",
    "diagnostika-veroyatnost-voprosy", "diagnostika-veroyatnost-zadachi",
    "dispersiya-i-kovariaciya", "dispersiya-i-kovariaciya-razbor",
    "graficheskiy-metod", "graficheskiy-metod-razbor",
    "kinematika", "kinematika-razbor",
    "matozhidanie", "matozhidanie-razbor",
    "neravenstva-zanyatie-01", "neravenstva-zanyatie-01-razbor",
    "ocenka-i-primer-zanyatie-01", "ocenka-i-primer-zanyatie-01-razbor",
    "ocenka-i-primer-zanyatie-02", "ocenka-i-primer-zanyatie-02-razbor",
    "olimpiada-01", "olimpiada-01-razbor", "olimpiada-02",
    "orthocenter", "orthocenter-razbor",
    "polynomials", "polynomials-razbor",
    "poryadok", "poryadok-dz", "poryadok-razbor",
    "raznoboy-01", "raznoboy-02", "raznoboy-02-razbor",
    "sravneniya", "sravneniya-dz", "sravneniya-dz-razbor", "sravneniya-razbor",
    "stepen-tochki", "stepen-tochki-razbor",
    "stereometriya-baza",
    "stereometriya-zanyatie-02", "stereometriya-zanyatie-02-razbor",
    "trehchlen", "trehchlen-dz", "trehchlen-razbor",
    "trial-math-physics-10", "trial-math-physics-10-razbor",
    "uravneniya-v-celyh", "uravneniya-v-celyh-razbor",
    "uslovnaya-veroyatnost", "uslovnaya-veroyatnost-razbor",
    "uslovnaya-veroyatnost-dz", "uslovnaya-veroyatnost-dz-razbor",
    "veroyatnost-sobytiya-dz", "veroyatnost-sobytiya-dz-razbor",
    "vpisannost", "vpisannost-dz", "vpisannost-razbor",
))

# Служебное и черновое наружу не идёт вовсе — этого нет и в белом списке,
# перечислено для ясности: .claude/, publish/, templates/, tex/drafts/, tex/notes/.


def parse_frontmatter(text):
    """Минимальный разбор YAML-шапки: скаляры и плоские списки.

    Свой, а не PyYAML: полей десяток, они описаны в templates/, и лишняя
    зависимость ради них не окупается.
    """
    m = re.match(r"^\ufeff?---\r?\n(.*?)\r?\n---\r?\n?", text, re.S)
    if not m:
        return {}, text
    body = text[m.end():]
    fm = {}
    key = None
    for line in m.group(1).splitlines():
        if not line.strip():
            continue
        if line.startswith("-") and key:                      # пункт списка
            fm.setdefault(key, [])
            if isinstance(fm[key], list):
                fm[key].append(line.lstrip("- ").strip())
            continue
        if ":" not in line:
            continue
        key, val = line.split(":", 1)
        key, val = key.strip(), val.strip()
        if val in ("", "[]"):
            fm[key] = [] if val == "[]" else ""
        elif val.startswith("[") and val.endswith("]"):
            fm[key] = [v.strip() for v in val[1:-1].split(",") if v.strip()]
        elif re.fullmatch(r"-?\d+", val):
            fm[key] = int(val)
        else:
            fm[key] = val.strip("\"'")
    return fm, body


CODE = re.compile(r"```.*?```|`[^`\n]*`", re.S)
FENCE = re.compile(r"^```[^\n]*\n(.*?)\n```", re.S | re.M)


def role_prompt(body):
    """Промпт роли — первый блок кода в её файле, без заголовка и пояснений.

    Кладётся в индекс, чтобы кнопка «Копировать» на вкладке «Роли» брала
    текст сразу: копирование обязано случиться в самом нажатии, а после
    загрузки файла браузер (Safari прежде всего) его уже не разрешает.
    """
    m = FENCE.search(body)
    return m.group(1).strip("\n") if m else ""
WIKI = re.compile(r"\[\[([^\]|]+?)(?:\|[^\]]+?)?\]\]")


def wiki_targets(body):
    """Имена, на которые заметка ссылается. Код вырезается: в примерах кода
    квадратные скобки означают что угодно, только не ссылку."""
    return sorted({m.group(1).strip() for m in WIKI.finditer(CODE.sub("", body))})


def title_of(fm, body, path):
    m = re.search(r"^#\s+(.+)$", body, re.M)
    if m:
        return m.group(1).strip()
    for field in ("tema", "title"):
        if fm.get(field):
            return str(fm[field])
    return path.stem


def pdf_pages(path):
    """Сколько страниц в PDF.

    Считаем объекты страниц прямо в файле. Способ грубый: если PDF сжат в объектные
    потоки, объекты в тексте не видны и счёт даст ноль. Для latexmk этого хватает,
    а ноль на странице просто не показывается — врать числом хуже, чем молчать.
    """
    try:
        raw = path.read_bytes()
    except OSError:
        return 0
    return len(re.findall(rb"/Type\s*/Page[^s]", raw))


def tex_title(path):
    """Название конспекта из титульного блока.

    Команды \\title в этих документах нет: титул набран вручную — центрированный
    блок, где название стоит после \\bfseries и бывает разбито на строки.
    Встречаются три записи одного и того же:

        {\\fontsize{40}{48}\\selectfont\\bfseries Гауссовы числа}
        {\\fontsize{40}{48}\\selectfont\\bfseries Формула Тейлора,}\\\\[0.5\\baselineskip]
        {\\fontsize{40}{48}\\selectfont\\bfseries ряды и прочие пределы}
        \\fontsize{40}{48}\\selectfont\\bfseries
        Поля частных.\\\\ Дробно-рациональные\\\\ функции

    Поэтому берём весь первый центрированный блок после \\begin{document},
    выкидываем из него команды оформления и переносы строк, а название —
    это то, что осталось. Резать по первому обратному слэшу нельзя: так
    «Поля частных. Дробно-рациональные функции» превращалось в «Поля частных.»
    Не нашлось — вернём пусто, и подписью станет имя файла.

    Типографика TeX переводится в символы: неразрывный пробел `~` — в пробел,
    `---` и `--` — в длинное и короткое тире. До 2026-10-22 их не трогали,
    и урок 16.10 висел на сайте как «Бросок и~окружность».
    """
    src = path.read_text(encoding="utf-8", errors="replace")
    start = src.find(r"\begin{document}")
    if start < 0:
        return ""

    body = src[start:]
    end = min((body.find(m) for m in (r"\end{titlepage}", r"\end{center}",
                                      r"\section") if body.find(m) > 0),
              default=len(body))
    block = body[:end]
    # комментарии в титуле бывают: про интервал, про размер — это не название
    block = re.sub(r"(?<!\\)%.*", "", block)
    cut = block.find(r"\bfseries")
    if cut < 0:
        return ""
    text = block[cut:]
    text = re.sub(r"\\\\(\[[^\]]*\])?", " ", text)          # переносы строк
    text = re.sub(r"\\fontsize\{[^}]*\}\{[^}]*\}", " ", text)
    text = re.sub(r"\\[A-Za-z]+\*?(\{[^}]*\})?", " ", text)   # прочие команды
    text = text.replace("{", " ").replace("}", " ")
    text = re.sub(r"(?<!\\)~", " ", text)
    text = text.replace("---", "—").replace("--", "–")
    return " ".join(text.split())[:80]


def tex_vid(path):
    """Вид листка из поля «Название» PDF: «Урок. Массивы в numpy» → «Урок».

    Название на сайте берётся из титула (tex_title), а вид в титуле набран
    отдельной меткой — \\metkaUrok, — которую разбор титула выкидывает
    вместе с прочими командами. В \\hypersetup{pdftitle=…} они вместе:
    до точки — вид, если это одно-три слова. Нет поля или точки — вида нет.
    Нужен там, где у одного названия несколько файлов: урок и шпаргалка
    к нему на вкладке «ИИ» встают одной группой и различаются видом.
    """
    try:
        src = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    m = re.search(r"pdftitle=\{([^{}]*)\}", src)
    if not m:
        return ""
    head, sep, _ = m.group(1).partition(". ")
    if not sep or len(head.split()) > 3:
        return ""
    return head.strip()


def tex_order(path):
    """Порядок документа в списке.

    Зачётные документы подписаны в первых строках номером подтемы:
    «%  Зачёт, подтема 5.8: …». По нему они и идут — как в списке вопросов,
    а не по латинскому имени файла, которое читателю ничего не говорит.
    У остальных документов номера нет, и они остаются в порядке имён.
    """
    try:
        head = path.read_text(encoding="utf-8", errors="replace")[:600]
    except OSError:
        return (1, path.stem)
    m = re.search(r"подтема\s+(\d+)\.(\d+)", head)
    if m:
        return (0, int(m.group(1)), int(m.group(2)))
    return (1, path.stem)


# Откуда берутся документы TeX и под какой группой они идут.
# Группа — имя подпапки внутри корня; у листков репетиторства она задана явно,
# чтобы листки не смешивались с конспектами. У листков физики группа — подпапка
# с приставкой раздела: `physics/problem-sets`, `physics/theory`. Приставка нужна, чтобы
# их подпапки не путались с одноимёнными в `tex/documents/`, а новая подпапка
# появлялась на вкладке «Физика» своим блоком без правки кода. Листки ИИ —
# так же, на вкладке «ИИ», с приставкой `ml/listki/`: группа `ml` у шпаргалок
# кружка из `tex/documents/ml/` уже занята.
TEX_ROOTS = (
    ("tex/documents", "", ""),
    ("tutoring/listki", "tutoring", ""),
    ("physics/sheets", "", "physics/"),
    ("ml/listki", "", "ml/listki/"),
)


def podtema(path):
    """Номер подтемы зачёта из первых строк исходника, «1.2», или пусто.

    Тот же источник, что у порядка в tex_order: «%  Зачёт, подтема 1.2: …».
    По первой цифре вкладка «Проекты» раскладывает зачёт по разделам.
    """
    try:
        head = path.read_text(encoding="utf-8", errors="replace")[:600]
    except OSError:
        return ""
    m = re.search(r"подтема\s+(\d+\.\d+)", head)
    return m.group(1) if m else ""


_DATES = None


def git_dates():
    """Путь в knowledge → дата последнего коммита, «2026-10-06».

    Один проход по истории, а не вызов на каждый файл: документов под сотню,
    и сотня вызовов git заметно тормозила бы выкладку. По дате вкладка
    «Проекты» ставит свежие темы репетиторства наверх и собирает «Актуальное».
    Проход один на всю сборку: даты нужны и документам, и файлам.

    Дату даёт правка содержимого, а не переезд. Коммиты из
    `.git-blame-ignore-revs` хранилища — массовые переименования и замены
    имён — дат не дают: иначе после такого коммита все задетые им файлы
    разом становятся «свежими» и забивают «Актуальное» (29.11.2026).
    Переименование ведёт к прежнему имени файла, и дата берётся из его
    настоящих правок; чистое переименование (R100) даты не даёт и вне списка.
    """
    global _DATES
    if _DATES is not None:
        return _DATES
    ignore = set()
    try:
        for line in (KNOWLEDGE / ".git-blame-ignore-revs").read_text(encoding="utf-8").splitlines():
            line = line.split("#", 1)[0].strip()
            if line:
                ignore.add(line)
    except OSError:
        pass
    try:
        log = subprocess.run(
            ["git", "-C", str(KNOWLEDGE), "log", "-M", "--format=%x00%H %cs", "--name-status"],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=60).stdout
    except (OSError, subprocess.SubprocessError):
        log = ""
    # история идёт от новых к старым; alias: имя в старых коммитах → нынешнее
    out, alias, day, skip = {}, {}, "", False
    for line in (log or "").splitlines():
        if line.startswith("\0"):
            sha, _, day = line[1:].partition(" ")
            skip = sha in ignore
            continue
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        status = parts[0]
        if status.startswith(("R", "C")) and len(parts) == 3:
            now = alias.get(parts[2], parts[2])
            if status.startswith("R"):
                alias[parts[1]] = now
            if not skip and status != "R100" and now not in out:
                out[now] = day
            continue
        if skip or status.startswith("D"):
            continue
        now = alias.get(parts[1], parts[1])
        if now not in out:
            out[now] = day
    _DATES = out
    return out


def file_date(rel, src):
    """Дата последнего коммита файла, а если его ещё нет в истории (выкладка
    берёт рабочее дерево) — время изменения."""
    day = git_dates().get(rel, "")
    if not day and src.exists():
        day = datetime.fromtimestamp(src.stat().st_mtime).strftime("%Y-%m-%d")
    return day


def tex_documents():
    """Список документов: исходник и собранный PDF рядом.

    Берётся прямо из папок, а не из заметок: заводить карточку на каждый документ
    значило бы держать в двух местах то, что и так видно в файлах.
    """
    dates = git_dates()
    out = []
    for root, fixed, prefix in TEX_ROOTS:
        src = KNOWLEDGE / root
        if not src.is_dir():
            continue
        # вглубь: конспекты собираются в подпапки-проекты, и каждая такая папка —
        # своя группа в списке, со своим README вместо заголовка
        # порядок по имени без расширения: так листок идёт раньше своего
        # разбора («…-10» короче «…-10-razbor»), а с расширением было бы
        # наоборот — дефис сортируется раньше точки
        for tex in sorted(src.rglob("*.tex"),
                          key=lambda p: (p.parent.as_posix(), tex_order(p))):
            # рисунки подключаются в основной документ, отдельным конспектом не являются
            if tex.stem.endswith("_figs") or tex.stem == "template":
                continue
            rel = tex.relative_to(KNOWLEDGE).as_posix()
            rel_pdf = rel[:-4] + ".pdf"
            # Документ, чей PDF изъят белым списком, в индекс не идёт совсем:
            # индекс публичный, и до 2026-10-22 в нём без файлов лежали
            # названия зачёта, старых листков и даже `-otvety`. Несобранный
            # документ из открытой папки остаётся — без ссылки, как и был.
            if skipped(rel_pdf):
                continue
            sub = tex.parent.relative_to(src).as_posix()
            group = fixed or (prefix.rstrip("/") if sub == "." else prefix + sub)
            pdf = tex.with_suffix(".pdf")
            # Дата — последнего коммита PDF, а если его ещё нет в истории
            # (выкладка берёт рабочее дерево) — время изменения файла.
            day = dates.get(rel_pdf) or dates.get(rel) or ""
            if not day and pdf.exists():
                day = datetime.fromtimestamp(pdf.stat().st_mtime).strftime("%Y-%m-%d")
            doc = {
                "title": tex_title(tex) or tex.stem,
                "tex": tex.name,
                "group": group,
                # PDF показывается, только если он собран; изъятые отсеяны выше
                "pdf": rel_pdf if pdf.exists() else "",
                "num": podtema(tex),
                "date": day,
            }
            vid = tex_vid(tex)
            if vid:
                doc["vid"] = vid
            out.append(doc)
    return out


# ── задачники курса по ИИ ─────────────────────────────────────────────────────
#
# С 2026-10-23 задачи курса — не серии листков, а задачники: длинные списки
# задач с метками, папка ml/kontest/<задачник>/ в knowledge. Условия задачника —
# один markdown, usloviya.md, он и так идёт на витрину заметкой по шаблону
# ml/**/*.md. Отсюда он ещё и разбирается на задачи: вкладка «ИИ» показывает
# строку на задачник, а по нажатию — сам задачник, как его страница на сайте курса
# (conduit-admin/vsosh-ii, treyl.html). Разбор — тот же, что в скрипте
# выкладки того сайта (.claude/meta/push-vsosh-ii.py в knowledge): скрипты
# выкладки самостоятельные, общего модуля у них нет. Сверку условий
# с проверкой делает тот скрипт; здесь — только разбор.
#
# Новый задачник, задача или метка появляются сами. Файлов задач на витрине нет:
# они ссылками на сайт курса, его адрес — поле ssylka карточки сайта. Картинка
# задачника — oblozhka.svg в его папке, копируется в data/thumbs/treyly/.

KONTEST = "ml/kontest"
KURS_CARD = "web/projects/vsosh-ii.md"
PUNKTY = {"а": "a", "б": "b", "в": "c", "г": "d"}

# Пока идёт интенсив к МЭ (30.11.2026, владелец: «скрой всё лишнее с сайта ии
# пока и странички ии на лучезарности, оставь только нужную теорию и 1 тур
# пока и план»): на вкладке «ИИ» — план и задачник «Туры», теория — ссылками
# в плане (блоки листков снимает app.js, ML_LISTKI). None — все задачники.
VIDNO_TREYLY = {"tour"}
# Тур задачника с турами (поле tour_size) открыт, если в плане интенсива есть
# его карточка дня «## Тур N — …», — так же решает скрипт выкладки сайта курса.
# Задачи закрытых туров не идут ни в задачник, ни в заметку с условиями:
# тур готовят заранее, а открывает его карточка. Плана нет — открыты все.
PLAN = "ml/listki/intensive/README.md"


def otkrytye_tury():
    """Номера туров с карточкой дня в плане интенсива; None — плана нет."""
    p = KNOWLEDGE / PLAN
    if not p.is_file():
        return None
    return {int(n) for n in re.findall(r"^##\s+Тур\s+(\d+)\b", p.read_text(encoding="utf-8"), re.M)}


def skrytye(cfg):
    """Номера задач (строками), которых пока нет на витрине: у задачника
    с турами — задачи туров без карточки в плане."""
    tury = otkrytye_tury() if cfg.get("tour_size") else None
    if tury is None:
        return set()
    return {n for n in cfg.get("zadachi", {}) if int(n) // 10 not in tury}


def bez_skrytyh(text, tid, skryt):
    """Условия без скрытых задач и без описаний меток, которые стоят только
    на них; остальной текст — как в файле. Тот же разрез, что у сайта курса."""
    if not skryt:
        return text
    blocks, cur = [], []
    for line in text.replace("\r\n", "\n").split("\n"):
        if line.startswith("## ") and cur:
            blocks.append(cur)
            cur = []
        cur.append(line)
    blocks.append(cur)
    task_re = re.compile(r"## %s(\d+)\.\s" % re.escape(tid))
    tags = {True: set(), False: set()}
    for b in blocks:
        m = task_re.match(b[0])
        first = next((x for x in b[1:] if x.strip()), "")
        if m and first.startswith("Метки:"):
            tags[m.group(1) in skryt] |= {t.strip() for t in first[len("Метки:"):].split(",") if t.strip()}
    only_hidden = tags[True] - tags[False]
    out = []
    for b in blocks:
        m = task_re.match(b[0])
        if m and m.group(1) in skryt:
            continue
        if b[0].strip() == "## Метки":
            kept, drop = [], False
            for line in b:
                mt = re.match(r"- \*\*(.+?)\*\* — ", line)
                if mt:
                    drop = mt.group(1) in only_hidden
                elif not line.startswith("  "):
                    drop = False
                if not drop:
                    kept.append(line)
            b = kept
        out.append(b)
    return "\n".join(x for b in out for x in b).rstrip("\n") + "\n"


def uslovie_skryt(src):
    """Условия задачника, если в них есть закрытые туры: (текст без них,
    сколько задач скрыто); иначе None — файл идёт как есть."""
    cfg_path = src.parent / "zadachi.json"
    if src.name != "usloviya.md" or not cfg_path.is_file():
        return None
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    skryt = skrytye(cfg) if "treyl" in cfg else set()
    if not skryt:
        return None
    return bez_skrytyh(src.read_text(encoding="utf-8"), cfg["treyl"], skryt), len(skryt)


def parse_usloviya(text, tid):
    """Условия задачника: заголовок, вступление, разделы до задач, метки и задачи.
    Задача — «## mat7. Название», под ним строка «Метки: …», текст и пункты
    «**а)** …» до следующего заголовка."""
    lines = text.replace("\r\n", "\n").split("\n")
    blocks, cur = [], {"head": None, "lines": []}
    for line in lines[1:]:
        if line.startswith("## "):
            blocks.append(cur)
            cur = {"head": line[3:].strip(), "lines": []}
        else:
            cur["lines"].append(line)
    blocks.append(cur)
    out = {"intro": "\n".join(blocks[0]["lines"]).strip(), "razdely": [],
           "metki": {}, "zadachi": []}
    task_re = re.compile(r"%s(\d+)\.\s+(.+)$" % re.escape(tid))
    for b in blocks[1:]:
        m = task_re.fullmatch(b["head"])
        body = "\n".join(b["lines"]).strip()
        if not m:
            if b["head"] == "Метки":
                for item in re.split(r"\n(?=- )", body):
                    mt = re.match(r"- \*\*(.+?)\*\* — (.+)$", item.strip(), re.S)
                    if mt:
                        out["metki"][mt.group(1)] = " ".join(mt.group(2).split())
            elif not out["zadachi"]:
                out["razdely"].append({"title": b["head"], "md": body})
            continue
        rest = list(b["lines"])
        while rest and not rest[0].strip():
            rest.pop(0)
        tags = []
        if rest and rest[0].startswith("Метки:"):
            tags = [t.strip() for t in rest.pop(0)[len("Метки:"):].split(",") if t.strip()]
        text_lines, parts, part, blank = [], [], None, True
        for line in rest:
            mp = re.match(r"\*\*([абвг])\)\*\*\s*(.*)$", line)
            if mp and blank:
                part = {"bukva": mp.group(1), "lines": [mp.group(2)]}
                parts.append(part)
            elif part is not None:
                part["lines"].append(line)
            else:
                text_lines.append(line)
            blank = not line.strip()
        zid = "%s%s" % (tid, m.group(1))
        out["zadachi"].append({
            "id": zid, "title": m.group(2).strip(), "metki": tags,
            "body": "\n".join(text_lines).strip(),
            "chasti": [{"bukva": p["bukva"], "id": zid + PUNKTY[p["bukva"]],
                        "md": "\n".join(p["lines"]).strip()} for p in parts]})
    return out


def treyly(seen):
    """Задачники: сводка для индекса и полный разбор в data/treyly.json.

    Задачник — папка ml/kontest/<задачник>/ с zadachi.json, где есть поле «treyl»,
    и usloviya.md, который ушёл на витрину. Не ушёл — задачника на витрине нет:
    белый список решает и здесь."""
    root = KNOWLEDGE / KONTEST
    card = KNOWLEDGE / KURS_CARD
    kurs = ""
    if card.is_file():
        kurs = parse_frontmatter(card.read_text(encoding="utf-8"))[0].get("ssylka", "")
    pics = THUMBS / "treyly"
    found, full = [], []
    for p in sorted(root.iterdir()) if root.is_dir() else []:
        cfg_path, md = p / "zadachi.json", p / "usloviya.md"
        if not (p.is_dir() and cfg_path.is_file() and md.is_file()):
            continue
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        rel = md.relative_to(KNOWLEDGE).as_posix()
        if "treyl" not in cfg or rel not in seen:
            continue
        tid = cfg["treyl"]
        if VIDNO_TREYLY is not None and tid not in VIDNO_TREYLY:
            continue
        u = parse_usloviya(bez_skrytyh(md.read_text(encoding="utf-8"), tid, skrytye(cfg)), tid)
        used = {}
        for z in u["zadachi"]:
            for m in z["metki"]:
                used[m] = used.get(m, 0) + 1
            c = cfg["zadachi"].get(z["id"][len(tid):], {})
            z["forma"] = c.get("tip", "otvet")
            ddir = p / "dannye" / z["id"]
            z["files"] = sorted(f.name for f in ddir.iterdir() if f.is_file()) \
                if ddir.is_dir() else []
        metki = [{"name": m, "opis": opis, "n": used[m]}
                 for m, opis in u["metki"].items() if m in used]
        entry = {"id": tid, "title": cfg["nazvanie"], "path": rel,
                 "date": file_date(rel, md), "n": len(u["zadachi"]),
                 "metki": [m["name"] for m in metki]}
        pic = p / "oblozhka.svg"
        if pic.is_file():
            pics.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(pic, pics / ("%s.svg" % tid))
            entry["thumb"] = (pics / ("%s.svg" % tid)).relative_to(HERE).as_posix()
        found.append((cfg.get("poryadok", 99), entry,
                      dict(entry, intro=u["intro"], razdely=u["razdely"], metki=metki,
                           zadachi=u["zadachi"])))
    found.sort(key=lambda x: (x[0], x[1]["id"]))
    keep = {"%s.svg" % e["id"] for _, e, _ in found}
    if pics.exists():
        for old in pics.glob("*.svg"):
            if old.name not in keep:
                old.unlink()
    (HERE / "data" / "treyly.json").write_text(
        json.dumps({"kurs": kurs, "treyly": [f for _, _, f in found]},
                   ensure_ascii=False, indent=1),
        encoding="utf-8", newline="\n")
    return [e for _, e, _ in found]


THUMBS = HERE / "data" / "thumbs"

# Сторона миниатюры по большему измерению, в пикселях. На карточке рисунок
# шириной 64, на плотном экране это втрое, и мельче уже мыло.
COVER_PX = 220


def cover_box(src):
    """Рамка иллюстрации обложки на первой странице PDF или None.

    Рамку пишет в PDF общая преамбула A5 (tex/preamble-a5.tex, «рамка
    обложки»): ArtBox первой страницы — ровно рисунок figCover с титула.
    Если ArtBox не задан, pdfinfo показывает его равным странице — значит,
    обложки нет. Числа — в пунктах PostScript, начало — левый нижний угол.
    """
    #  Кодировка явно и с заменой: pdfinfo печатает заголовок PDF в UTF-8,
    #  а в локали cp1251 байт 0x98 из заглавной «И» не декодируется — поток
    #  чтения падал, stdout оставался None, и сборка вставала (2026-10-17).
    #  Разбираются только строки рамок, так что заменённый символ не мешает.
    try:
        res = subprocess.run(["pdfinfo", "-box", "-f", "1", "-l", "1", str(src)],
                             capture_output=True, text=True, encoding="utf-8",
                             errors="replace", timeout=30)
    except (OSError, subprocess.SubprocessError):
        return None
    boxes = {}
    for line in (res.stdout or "").splitlines():
        m = re.match(r"Page\s+1\s+(\w+):\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)", line)
        if m:
            boxes[m.group(1)] = tuple(float(v) for v in m.groups()[1:])
    art, page = boxes.get("ArtBox"), boxes.get("CropBox") or boxes.get("MediaBox")
    if not art or not page or art == page or art[2] <= art[0] or art[3] <= art[1]:
        return None
    return art, page


def make_thumbs(docs, files):
    """Миниатюра — иллюстрация с титула: data/thumbs/<путь>.png.

    С 2026-10-08 это не первая страница целиком, а только рисунок обложки
    (владелец: «не надо превью pdf, просто иллюстрацию с титульника»).
    Рамку рисунка берём из PDF — см. cover_box. У документа без обложки
    миниатюры нет вовсе, и сайт ставит на её место то же, что ставил
    до миниатюр; со временем обложка будет у всех.

    Рисует pdftoppm из поставки MiKTeX — он есть на обеих машинах: вся
    страница в таком разрешении, чтобы рисунок вышел COVER_PX по большей
    стороне, и вырезка по рамке. PNG, а не JPEG: рисунки плоские, с резкими
    краями, и JPEG покрывал их грязью. Картинка пересобирается, только если
    PDF новее её. Нет pdftoppm или pdfinfo — миниатюр нет, а сайт без них
    работает как раньше. Миниатюра пропавшего документа или документа,
    потерявшего обложку, удаляется — как и прежние JPEG первых страниц.
    """
    if not (shutil.which("pdftoppm") and shutil.which("pdfinfo")):
        print("pdftoppm или pdfinfo не найден — миниатюры не обновлялись")
        return
    made = {}

    def thumb(rel):
        if rel in made:
            return made[rel]
        src = KNOWLEDGE / rel
        out = THUMBS / (rel[:-4] + ".png")
        made[rel] = None
        if not src.exists():
            return None
        fresh = out.exists() and out.stat().st_mtime >= src.stat().st_mtime
        if not fresh:
            box = cover_box(src)
            if not box:
                return None
            (x0, y0, x1, y1), (px0, py0, px1, py1) = box
            dpi = COVER_PX * 72 / max(x1 - x0, y1 - y0)
            k = dpi / 72
            out.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(["pdftoppm", "-png", "-r", "%.3f" % dpi,
                            "-f", "1", "-l", "1",
                            "-x", str(round((x0 - px0) * k)),
                            "-y", str(round((py1 - y1) * k)),
                            "-W", str(round((x1 - x0) * k)),
                            "-H", str(round((y1 - y0) * k)),
                            "-singlefile", str(src), str(out.with_suffix(""))],
                           capture_output=True, timeout=60)
        if out.exists():
            made[rel] = out.relative_to(HERE).as_posix()
        return made[rel]

    for d in docs:
        if d["pdf"] and thumb(d["pdf"]):
            d["thumb"] = made[d["pdf"]]
    for f in files:
        if f["path"].endswith(".pdf") and thumb(f["path"]):
            f["thumb"] = made[f["path"]]
    keep = {HERE / p for p in made.values() if p}
    if THUMBS.exists():
        for old in list(THUMBS.rglob("*.jpg")) + list(THUMBS.rglob("*.png")):
            if old not in keep:
                old.unlink()


def hidden(rel):
    """В пути есть папка или файл, чьё имя начинается с точки.

    Точка в начале имени по соглашению означает служебное: `.venv` рабочего
    окружения, `.claude`, `.gitkeep`. Публиковать такое незачем никогда,
    поэтому правило общее, а не список конкретных имён.

    Отсекать приходится здесь, потому что `pathlib.glob` скрытые имена
    не пропускает — в отличие от шелла, он заходит и в `.venv`, и матчит
    `.gitkeep`. Без этой проверки белый список перестаёт быть белым: шаблон
    `manim/**/*.md` увёл на витрину 18 файлов LICENSE из `manim/.venv`, и
    от публикации их спас только `.gitignore` витрины — то есть случайность.
    """
    return any(part.startswith(".") for part in rel.split("/"))


def skipped(rel):
    """Файл под шаблон попал, но публиковать его не надо."""
    p = pathlib.PurePosixPath(rel)
    return (rel in EXCLUDE or hidden(rel)
            or rel.startswith(tuple(d + "/" for d in EXCLUDE_DIRS))
            or (p.suffix == ".md"
                and rel.startswith(tuple(d + "/" for d in PRIVATE_MD))
                and not rel.startswith(tuple(d + "/" for d in PUBLIC_MD)))
            or p.stem.endswith(PRIVATE_SUFFIX)
            or (str(p.parent) == "tutoring/listki"
                and (p.name.startswith(ARHIV_LISTKI) or p.stem in SNYATYE_LISTKI)))


def collect():
    seen, notes, files = set(), [], []
    for pattern in INCLUDE:
        for src in sorted(KNOWLEDGE.glob(pattern)):
            if not src.is_file():
                continue
            rel = src.relative_to(KNOWLEDGE).as_posix()
            if skipped(rel) or rel in seen:
                continue
            seen.add(rel)

            dst = HERE / "data" / "notes" / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            cut = uslovie_skryt(src) if rel.startswith(KONTEST + "/") else None
            if cut:
                dst.write_text(cut[0], encoding="utf-8", newline="\n")
                print("%s: закрытых туров задач %d — на витрину не идут" % (rel, cut[1]))
            else:
                shutil.copy2(src, dst)

            folder = str(pathlib.PurePosixPath(rel).parent)
            folder = "" if folder == "." else folder

            if src.suffix == ".md":
                fm, body = parse_frontmatter(src.read_text(encoding="utf-8"))
                note = {
                    "path": rel,
                    "folder": folder,
                    "title": title_of(fm, body, src),
                    "fm": fm,
                    "links": wiki_targets(body),
                }
                if fm.get("type") == "rol":
                    prompt = role_prompt(body)
                    if prompt:
                        note["prompt"] = prompt
                notes.append(note)
            elif src.suffix == ".pdf":
                files.append({
                    "path": rel,
                    "folder": folder,
                    "title": src.stem,
                    "kind": "pdf",
                    "pages": pdf_pages(src),
                    "size": src.stat().st_size,
                    # серии матцентра попадают в «Актуальное» по этой дате
                    "date": file_date(rel, src),
                })
    return notes, files, seen


def unpublished(seen):
    """Файлы зоны владельца, не попавшие ни под один шаблон.

    Нужно затем, чтобы «на сайте этого нет» перестало быть тихой пропажей.
    Раздел, забытый в белом списке, ничем себя не выдаёт: сайт просто не
    показывает содержимое, и заметить это можно только случайно.
    """
    out = []
    for src in sorted(KNOWLEDGE.rglob("*")):
        if not src.is_file():
            continue
        rel = src.relative_to(KNOWLEDGE).as_posix()
        # служебная зона (`.claude/`, `.git/`, `.idea/`) отсеивается общим
        # правилом точки в `skipped()` ниже — отдельного списка имён тут нет
        # нарочно: два списка одного и того же расходятся.
        if src.suffix.lower() not in (".md", ".pdf"):
            continue
        if rel in seen or skipped(rel):
            continue
        out.append(rel)
    return out


def stamp_html(build):
    """Метка сборки в странице. По ней страница из кэша понимает, что она старая:
    сверяет себя с config.json, который тянется мимо кэша, и перезагружается."""
    page = HERE / "index.html"
    text = page.read_text(encoding="utf-8")
    text = re.sub(r'(\?v=)[0-9A-Za-z]+', r"\g<1>" + build, text)
    text = re.sub(r'(<meta name="build" content=")[0-9A-Za-z]+(")',
                  r"\g<1>" + build + r"\g<2>", text)
    page.write_text(text, encoding="utf-8", newline="\n")


def stamp_css():
    """Метка содержимого у картинок фона в стилях: url("muar.svg?v=<хеш>").

    Стили тянутся с меткой сборки и всегда свежие, а картинки, на которые они
    ссылаются, браузер держал в кэше по старому адресу. 08.10.2026 так и
    вышло: свежие стили ждали плитку 96 на 48, а телефон подставил старую
    480 на 240 — веер сжался впятеро. Метка — от содержимого файла, а не от
    сборки: адрес меняется, только когда меняется сама картинка, и стили
    не правятся на каждой выкладке. Шрифты не трогаем — их адрес должен
    совпадать с предзагрузкой в index.html.
    """
    css = HERE / "assets" / "style.css"
    text = css.read_text(encoding="utf-8")

    def mark(m):
        src = HERE / "assets" / m.group(1)
        if not src.exists():
            return m.group(0)
        return 'url("%s?v=%s")' % (m.group(1), hashlib.md5(src.read_bytes()).hexdigest()[:8])

    new = re.sub(r'url\("([\w.-]+\.svg)(?:\?v=[0-9a-f]+)?"\)', mark, text)
    if new != text:
        css.write_text(new, encoding="utf-8", newline="\n")


def main():
    if not KNOWLEDGE.is_dir():
        sys.exit("не найден knowledge: %s" % KNOWLEDGE)

    out = HERE / "data" / "notes"
    if out.exists():
        shutil.rmtree(out)          # копия целиком перестраивается: удалённое в
    out.mkdir(parents=True)          # knowledge должно исчезнуть и здесь

    notes, files, seen = collect()
    tex = tex_documents()
    make_thumbs(tex, files)
    trails = treyly(seen)
    build = datetime.now().strftime("%Y%m%d%H%M")

    (HERE / "data" / "index.json").write_text(
        json.dumps({"notes": notes, "files": files, "tex": tex, "treyly": trails},
                   ensure_ascii=False, indent=1),
        encoding="utf-8", newline="\n")

    # Подписи под названием нет: «листки, серии, конспекты» снята владельцем
    # 2026-10-07 — перечень устаревал быстрее, чем его правили.
    config = {
        # с 2026-10-07 сайт называется по каналу владельца
        "title": "Лучезарность",
        "noindex": True,
        "build": build,
    }
    (HERE / "data" / "config.json").write_text(
        json.dumps(config, ensure_ascii=False, indent=2),
        encoding="utf-8", newline="\n")

    stamp_css()
    stamp_html(build)

    linked = sum(len(n["links"]) for n in notes)
    print("сборка %s: заметок %d, PDF %d, конспектов TeX %d, задачников %d, вики-ссылок %d"
          % (build, len(notes), len(files), len(tex), len(trails), linked))
    if notes and not linked:
        print("связей между заметками нет — обратные ссылки будут пустыми")

    # Содержимое есть, а на сайте его нет — это должно быть видно сразу,
    # а не выясняться через месяц.
    lost = unpublished(seen)
    if lost:
        print("\nне попало на сайт (%d):" % len(lost))
        for rel in lost[:20]:
            print("   " + rel)
        if len(lost) > 20:
            print("   ... и ещё %d" % (len(lost) - 20))
        print("если это должно публиковаться — нужен шаблон в INCLUDE")


if __name__ == "__main__":
    main()
