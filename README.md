# Audio

Музыкальный плеер на Nuxt 4 и Vue. Браузер, PWA и WebKit-оболочки используют один интерфейс и один API.

| Каталог | Ответственность |
| --- | --- |
| apps/web/src, apps/web/public | FSD, воспроизведение, SSR-страницы, service worker и иконки |
| apps/server | Nitro, маршруты, middleware, сессии, интеграции, Drizzle и тесты |
| packages/contracts | Общие типы и чистые функции через #shared или @audio/contracts |
| [apps/macos](apps/macos/README.md) | AppKit, WebKit и медиаклавиши |
| [apps/ios](apps/ios/README.md) | Экспериментальный проект WebKit для iPhone |

## Локальный запуск

Команды выполняются из корня. Используйте Node.js с поддержкой запуска TypeScript и npm (проверено на Node 26). npm workspaces сохраняют версии существующего package-lock.json. Корневой пакет собирает обе части приложения.

Задайте NUXT_SESSION_PASSWORD длиной не менее 32 символов в локальном окружении. Остальные параметры перечислены в .env.example. Для локальной PGlite оставьте DATABASE_URL и NUXT_DB_URL незаданными, в том числе в .env. При заданном URL приложение подключается к указанной БД.

```sh
npm ci
npm run dev
```

Откройте http://127.0.0.1:3000/login. Команда dev применяет схему локальной PGlite в .data/pglite. Команда npm run db:push применяет схему к выбранной БД, включая удалённую, если задан URL.

## Общая сборка

`npm run build` собирает сайт и API в .output. Запуск через `node .output/server/index.mjs`. На Vercel остаётся единый Nuxt с теми же маршрутами, cookie и OAuth callback. Корневой nuxt.config.ts объединяет apps/web/config.ts и apps/server/config.ts.

## Раздельный локальный запуск

Откройте два терминала в корне. В первом запустите API с NUXT_SESSION_PASSWORD и нужными интеграциями. Во втором нужны только адреса и публичные параметры.

```sh
# Терминал 1, 127.0.0.1:3001
npm run dev:server

# Терминал 2, 127.0.0.1:3000
export AUDIO_API_ORIGIN=http://127.0.0.1:3001
export AUDIO_WEB_ORIGIN=http://127.0.0.1:3000
npm run dev:web
```

Открывайте http://127.0.0.1:3000/login. Браузер и SSR используют относительные /api. Прокси apps/web/gateway принимает только настроенные локальные HTTP-адреса с портом. Он задаёт Host для OAuth и WebAuthn из AUDIO_WEB_ORIGIN и отбрасывает входящие Forwarded и X-Forwarded-*. Клиентские функции nuxt-auth-utils подключаются в apps/web/auth-client.ts. При обновлении пакета проверьте пути к runtime и выполните smoke.

Для проверки собранных процессов остановите dev-серверы и выполните `npm run build:server` и `npm run build:web`. Запустите их в тех же терминалах с переменными окружения из примера.

```sh
# Терминал 1, .output-api
HOST=127.0.0.1 PORT=3001 npm run start:server
# Терминал 2, .output-web
HOST=127.0.0.1 PORT=3000 npm run start:web
```

Передайте переменные окружения процессам Node явно. Для локальной схемы предварительно выполните dev:server без URL удалённой БД. Не открывайте одну папку PGlite двумя процессами одновременно. Раздельный режим рассчитан на loopback одной машины. Для публикации используйте общую сборку.

## Проверки

```sh
npm test
npm run typecheck
npm run check:autoimport
npm run check:boundaries
npm run test:macos
# После сборки всех трёх вариантов
npm run smoke
```

Smoke запускает готовые артефакты на свободных портах с временной PGlite и синтетической сессией. Проверяет SSR, PWA, доступ к API, cookie, OAuth redirect, параметры WebAuthn и Range на локальном HTTP-сервере. При build:web отдельная проверка ищет серверные обработчики, драйверы БД и маркеры закрытой конфигурации.

## macOS и iOS

В GitHub откройте **Actions → Build macOS → Run workflow**. Скачайте артефакт **Audio-macOS-arm64** и распакуйте DMG. Ручной запуск доступен после появления workflow в основной ветке. Для обычной сборки оставьте publish выключенным.

Push в main с изменениями apps/macos выпускает GitHub Release с DMG. PR, другие ветки и изменения одного workflow только проверяют сборку. Для ручного выпуска выберите main и publish. Первый тег берёт версию из Info.plist (macos-v0.1.1), следующие учитывают только коммиты macOS. Изменение с ! или BREAKING CHANGE даёт major, feat даёт minor, остальные дают patch. При ручном выпуске можно выбрать bump. Строки Release-note: в теле коммита заменяют его заголовок в заметках. Номер сборки равен числу коммитов в истории плюс два. Версии меняются только в копии plist при сборке. Повторный запуск для уже помеченного SHA не публикует новый релиз.

DMG содержит приложение с подписью ad-hoc и ссылку на Applications. Для распространения с доверенной подписью нужны Developer ID и отдельная нотарификация Apple.

Для сборки macOS с Command Line Tools выполните `apps/macos/build.sh`. Результат остаётся в apps/macos/dist. Для iOS откройте apps/ios/Audio.xcodeproj в Xcode. Оболочки по умолчанию открывают опубликованный сайт.

Правила разработки и ссылки на документацию функций находятся в [AGENTS.md](AGENTS.md).

## Лицензия

Исходный код Audio распространяется по [MIT](LICENSE). Музыкальные записи, обложки, тексты, товарные знаки и материалы сторонних сервисов не лицензируются этим файлом; к ним применяются условия их правообладателей и соответствующих сервисов.
