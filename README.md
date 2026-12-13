# Корзинка: планировщик питания и закупок

PWA на Next.js (App Router) + MongoDB + Groq. Открывается в телефоне, ставится ярлыком на главный экран.

Анкета из 12 шагов: магазины, кто ест и сколько порций, приёмы пищи, дни готовки, техника на кухне,
тип питания, подход к готовке, калории, аллергии, нелюбимые продукты, что уже есть дома, бюджет
(ползунок с минимальной суммой). Потом пять этапов анализа, каждый со своей анимацией:
скидки недели, подбор рецептов (Groq), корзина, сверка с бюджетом, план. План открывается по ссылке `/plan/<id>`.

## Запуск у себя

```bash
npm install
cp .env.example .env.local   # заполните, что нужно
npm run dev                  # http://localhost:3000
```

Без переменных окружения приложение тоже работает: справочник цен, 33 встроенных рецепта и демо-скидки.
Service worker включается только в production-сборке (`npm run build && npm start`).

## Переменные окружения

Ключи задавайте сами в Vercel → Project → Settings → Environment Variables. Не пересылайте их в чат.

| Переменная | Зачем |
|---|---|
| `MONGODB_URI`, `MONGODB_DB` | MongoDB Atlas: настоящие цены и скидки, сохранённые планы. Без неё планы живут только в телефоне. |
| `GROQ_API_KEY`, `GROQ_MODEL` | Подбор рецептов ИИ. Без ключа используется встроенная библиотека. |
| `ADMIN_TOKEN` | Доступ к `/api/admin/import` и ручному запуску `/api/cron/sync`. |
| `CRON_SECRET` | Vercel Cron раз в сутки вызывает `/api/cron/sync` (см. `vercel.json`). |
| `KASPI_API_TOKEN`, `KASPI_API_BASE`, `KASPI_SKU_MAP`, `KASPI_OFFERS_URL` | Kaspi API продавца. Показывает только товары вашего магазина, цен Magnum и других сетей там нет. Выключено, пока не заданы токен и карта артикулов. |
| `ENABLE_ARBUZ_ADAPTER`, `ARBUZ_SOURCE_URLS` | Опрос Arbuz.kz. Выключен по умолчанию, см. ниже. |
| `ENABLE_GALMART_ADAPTER` | Заготовка для Galmart, выключена. |

После подключения MongoDB один раз выполните `MONGODB_URI=... npm run seed`, чтобы загрузить справочник товаров.

## Откуда берутся цены

У сетей Алматы нет открытого публичного API цен. Поэтому:

1. **Справочник** (`data/catalog.json`): 79 товаров с примерными ценами по Алматы на декабрь 2026 и
   поправкой на магазин (`lib/stores.ts`). В приложении такие цены подписаны как примерные.
2. **Загрузка вручную** через `POST /api/admin/import` с заголовком `Authorization: Bearer <ADMIN_TOKEN>`:
   - JSON: `{"prices":[{"storeId":"magnum","productKey":"milk","price":610}],"deals":[{"storeId":"small","productKey":"eggs","price":790,"oldPrice":900,"validTo":"2026-12-20"}]}`
   - CSV (`Content-Type: text/csv`): `type,storeId,productKey,price,oldPrice,validTo`
   - Сохранённый ответ Arbuz.kz: `{"arbuz": {"data":[ ... ]}}`. Товары сами сопоставятся со справочником
     (`lib/adapters/arbuz.ts`), цены пересчитаются на нашу фасовку, скидки возьмутся из `pricePrevious`.
3. **Модули магазинов** (`lib/adapters/`), запускаются по расписанию:
   - Arbuz.kz: разбор ответа готов. Сам опрос выключен, потому что магазин в robots.txt просит не
     обращаться к `/api/`. Включайте `ENABLE_ARBUZ_ADAPTER=true` только с разрешения магазина.
   - Galmart: то же правило в robots.txt, модуль пока заглушка.
   - Kaspi: только API продавца.

Пока настоящих скидок нет, этап «скидки недели» показывает демо-скидки с пометкой «демо».

`storeId`: `magnum`, `small`, `arbuz`, `galmart`, `anvar`. `productKey`: ключи из `data/catalog.json`.

## Устройство

- `components/Wizard.tsx`: анкета; `components/ToolIcons.tsx`: нарисованная техника; `components/Analysis.tsx` и `Loaders.tsx`: этапы с анимацией; `components/PlanView.tsx`: план и корзина.
- `lib/planner.ts`: подбор блюд по дням, корзина (один магазин или два, если дешевле на 7% и больше), подгонка под бюджет, расчёт минимального бюджета.
- `lib/groq.ts`: запрос к Groq с JSON-ответом; ИИ может брать только товары из справочника.
- `app/api/*`: stores, deals, recipes, basket, budget/min, budget/check, plan, plan/[id], admin/import, cron/sync.
- `public/sw.js`: офлайн-кэш страниц и статики, запросы к `/api` не кэшируются.

## Деплой на Vercel

1. Залейте папку в репозиторий GitHub и импортируйте его в Vercel (Framework: Next.js).
2. Задайте переменные окружения в настройках проекта.
3. Для MongoDB Atlas разрешите доступ с адресов Vercel (Network Access → 0.0.0.0/0 или интеграция Atlas).
