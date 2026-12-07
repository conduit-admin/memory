# Интенсив к МЭ

Муниципальный этап — **9 декабря**. До него — девять пробных туров,
по туру в день, с 30.11 по 8.12.

- **Тур** — как на этапе: 180 минут подряд, шесть задач по 100 баллов.
  Формат — двух видов, как у прошлогоднего Сириуса и как у Московской
  области в этом году. В первом задачи 1–3 — математика с ответом,
  на бумаге, 4 — таблица, 5–6 — программы на Python с подзадачами.
  Во втором 1–4 — задачи с ответом, 5 — таблицы, ответ — CSV-файл,
  6 — модель: прогноз по `train.csv` для `test.csv`, балл по метрике.
- Задачи свои, по мотивам прошлых муниципальных этапов, кое-где чуть
  сложнее. Тема задачи заранее не названа, как на этапе. Туры 3 и 5 —
  в формате Московской области, остальные — как у Сириуса.
- Тур 3 — настоящий вариант муниципального этапа Московской области
  2026/27, условия — в задачнике. Данные к задачам E и F не опубликованы,
  в задачнике свои того же устройства.
- Разминка к задаче-модели — `ml43`–`ml45` в [задачнике «ML»](https://conduit-admin.github.io/vsosh-ii/treyl.html#ml):
  прогноз по `train.csv`, сдача файлом предсказаний, балл по метрике.
  Теория к ней — шпаргалка «Задача-модель: от train до ответа».
- Задачник «Туры»: номер — тур и задача, `tour13` — тур 1, задача 3.
  Сдача — архивом проверки с [сайта курса](https://conduit-admin.github.io/vsosh-ii/),
  как все задачи курса: `python kontest.py tour13a <ответ>`, вердикт сразу,
  таймера нет. Таблица тура — `python kontest.py itog "тур 1"`.
- Теория — шпаргалки и уроки ниже: заглянуть и вспомнить.

| Тур | День |
|---|---|
| 1 | пн 30.11 |
| 2 | вт 1.12 |
| 3 | ср 2.12 |
| 4 | чт 3.12 |
| 5 | пт 4.12 |
| 6 | сб 5.12 |
| 7 | вс 6.12 |
| 8 | пн 7.12 |
| 9 | вт 8.12 |

## Под рукой: шпаргалки

- [Математика перед МЭ](https://conduit-admin.github.io/vsosh-ii/data/files/math-review-cheatsheet.pdf) — повторение: матрицы, вероятность, метрики, линейные модели
- [Таблицы в pandas](https://conduit-admin.github.io/vsosh-ii/data/files/tablicy-shpargalka.pdf)
- [Массивы в numpy](https://conduit-admin.github.io/vsosh-ii/data/files/massivy-shpargalka.pdf)
- [Вероятность в задачах ML](https://conduit-admin.github.io/vsosh-ii/data/files/probability-shpargalka.pdf)
- [Метрики и лучшая константа](https://conduit-admin.github.io/vsosh-ii/data/files/metrics-shpargalka.pdf)
- [Матрицы](https://conduit-admin.github.io/vsosh-ii/data/files/matricy-shpargalka.pdf)
- [Матрицы в numpy](https://conduit-admin.github.io/vsosh-ii/data/files/matricy-shpargalka-numpy.pdf) — как посчитать программой и где счёт врёт
- [Ближайшие соседи](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-1-sosedi-shpargalka.pdf)
- [Решающие деревья](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-2-derevya-shpargalka.pdf)
- [Линейная регрессия](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-3-regressiya-shpargalka.pdf)
- [Логистическая регрессия и перцептрон](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-4-klassifikatory-shpargalka.pdf)
- [k-средних](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-5-k-srednih-shpargalka.pdf)
- [Программы тура](https://conduit-admin.github.io/vsosh-ii/data/files/prog-shpargalka.pdf)
- [Задача-модель: от train до ответа](https://conduit-admin.github.io/vsosh-ii/data/files/model-task-cheatsheet.pdf)

## Под рукой: уроки

- [Динамика к муниципу](https://conduit-admin.github.io/vsosh-ii/data/files/municipal-dp.pdf)
- [ML к муниципу](https://conduit-admin.github.io/vsosh-ii/data/files/municipal-ml.pdf)
- [Таблицы в pandas](https://conduit-admin.github.io/vsosh-ii/data/files/tablicy.pdf)
- [Массивы в numpy](https://conduit-admin.github.io/vsosh-ii/data/files/massivy.pdf)
- [Матрицы как преобразования](https://conduit-admin.github.io/vsosh-ii/data/files/matricy.pdf)
- [Ближайшие соседи](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-1-sosedi.pdf)
- [Решающие деревья](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-2-derevya.pdf)
- [Линейная регрессия](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-3-regressiya.pdf)
- [Логистическая регрессия и перцептрон](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-4-klassifikatory.pdf)
- [k-средних](https://conduit-admin.github.io/vsosh-ii/data/files/modeli-5-k-srednih.pdf)

## Тур 1 — пн 30.11

- [Задачи тура 1](https://conduit-admin.github.io/vsosh-ii/treyl.html#tour)

## Тур 2 — вт 1.12

- [Задачи тура 2](https://conduit-admin.github.io/vsosh-ii/treyl.html#tour)

## Тур 3 — ср 2.12

- [Задачи тура 3](https://conduit-admin.github.io/vsosh-ii/treyl.html#tour)
