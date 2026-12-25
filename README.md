# FootAI Прогнозы — ИИ-прогнозы на футбол на автопилоте

Статический сайт на **Astro** + автоматический пайплайн на **Node.js 24** и **GitHub Actions**:
- Собирает завтрашние матчи, таблицы, форму (5 игр) и H2H из **`football-data.org`** (АПЛ, Ла Лига, Серия А, Бундеслига, Лига 1, ЛЧ).
- Собирает **РПЛ** и обогащает топ-матчи (травмы + кэфы) через **`API-Football`** в пределах бесплатного лимита (100 req/день).
- Отправляет статистику в **DeepSeek API** и получает структурированный прогноз на русском.
- После окончания матча автоматически подтягивает счёт и выставляет бейдж **«Зашёл» / «Не зашёл»**.

## Быстрый старт локально (без API-ключей)

```bash
npm install
npm run pipeline:generate -- --mock
npm run dev
```

Откройте `http://localhost:4321` — вы увидите главную с фильтрами и страницы матчей (предстоящие + завершённые с бейджами).

## Подключение реальных API-ключей

1. Скопируйте `.env.example` в `.env`:
   - `DEEPSEEK_API_KEY` — ключ [DeepSeek Platform](https://platform.deepseek.com/)
   - `FOOTBALL_DATA_API_KEY` — бесплатный ключ [football-data.org](https://www.football-data.org/client/register)
   - `API_FOOTBALL_KEY` — бесплатный ключ [API-Football](https://dashboard.api-football.com/) (РПЛ + травмы/кэфы для топ-матчей)
2. Запустите генерацию на завтра:
   ```bash
   npm run pipeline:generate
   ```
   Или на конкретную дату:
   ```bash
   npm run pipeline:generate -- --date=2026-12-27
   ```
3. Проверка и проставление итоговых счетов для прошедших матчей:
   ```bash
   npm run pipeline:settle
   ```

## Деплой на автопилоте (0 ₽ за сервер)

1. Загрузите репозиторий на **GitHub**.
2. В настройках репозитория (`Settings → Secrets and variables → Actions`) добавьте секреты:
   - `DEEPSEEK_API_KEY`
   - `FOOTBALL_DATA_API_KEY`
   - `API_FOOTBALL_KEY`
3. Подключите репозиторий к **Vercel** или **Cloudflare Pages** (команда сборки `npm run build`, папка вывода `dist`).
4. Готово: GitHub Actions сам будет каждый день добавлять новые прогнозы и каждые 4 часа проставлять итоговые счета и бейджи, а хостинг будет автоматически пересобирать сайт при каждом коммите.

## Команды

- `npm run dev` — локальный dev-сервер Astro
- `npm run build` — статическая сборка в `dist/`
- `npm test` — юнит-тесты калькулятора исходов (`Зашёл / Не зашёл`)
- `npm run pipeline:generate` — сбор матчей и генерация прогнозов через DeepSeek
- `npm run pipeline:settle` — обновление итоговых счетов и бейджей
