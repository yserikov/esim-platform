# Серверный API

Собственный сервер на Python + FastAPI. Исходный код размещён в `app/`.

Сервер отвечает за логику приложения и интеграцию с поставщиком eSIM.
Секретный партнёрский токен используется только здесь.

## Запуск

Из корня репозитория (Python 3.12 или новее):

```bash
python3 -m venv apps/api/.venv
apps/api/.venv/bin/python -m pip install -r apps/api/requirements.lock
apps/api/.venv/bin/python -m pip install --no-deps -e apps/api
npm run api
```

Перед запуском создайте корневой `.env` из `.env.example`, если он ещё не создан.
Заполните `ESIM_PARTNER_TOKEN` партнёрским ключом `sk_live_…` и
`ESIM_PUBLISHABLE_KEY` публичным ключом `pk_live_…`. Этот файл не
попадает в Git и не используется мобильным клиентом. После изменения `.env`
перезапустите сервер.

По умолчанию пример `.env` задаёт `API_HOST=0.0.0.0`, чтобы сервер был доступен
телефону в той же локальной сети. Браузер приложения разрешён через
`API_CORS_ORIGINS`. Для другого адреса браузера добавьте его origin в этот список.

## Docker Compose на Linux VPS

Установите Docker Engine и плагин Docker Compose. Скопируйте на VPS
`compose.yaml`, `apps/api/Dockerfile`, `apps/api/.dockerignore`,
`apps/api/requirements.lock` и `apps/api/app/`. Передайте корневой `.env`
отдельно по SSH. Он содержит настройки SMTP, `AUTH_OTP_SECRET` и ключи
поставщика. При чистом развёртывании не копируйте `apps/api/var`. Для
веб-клиента задайте точный адрес фронтенда в `API_CORS_ORIGINS`.

Из корня перенесённого проекта выполните:

```bash
chmod 600 .env
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:8000/health
```

Compose использует сетевое пространство Linux-хоста, чтобы Caddy или Nginx
на том же VPS мог проксировать запросы на `127.0.0.1:8000`. Привязка API к
loopback сохраняется и внутри контейнера. При необходимости освободите порт
8000, если на нём уже запущена версия API без Docker.

Обе SQLite-базы создаются в томе `tursim_api_data`. Контейнер можно
пересобрать командой `docker compose up -d --build`, данные сохранятся.
Команда `docker compose down -v` удаляет том с данными. Журналы доступны
через `docker compose logs --tail=100 api`.

После настройки HTTPS проверьте вход по коду из письма и укажите публичный
адрес API в `EXPO_PUBLIC_API_URL` при сборке клиента.

### Резервные копии SQLite вне VPS

На отдельном Linux-компьютере с SSH-доступом к VPS установите Restic и Python 3.
Из корня репозитория один раз установите скрипт и пользовательский таймер.

```bash
set -e
umask 077
backup_home="$HOME/.local/lib/tursim-backup"
config_dir="$HOME/.config/tursim-backup"
install -d -m 700 "$config_dir" "$HOME/.local/share/tursim-backup" "$HOME/.config/systemd/user"
install -D -m 700 scripts/backup-tursim.sh "$backup_home/scripts/backup-tursim.sh"
install -D -m 600 apps/api/scripts/backup_databases.py "$backup_home/apps/api/scripts/backup_databases.py"
install -m 644 scripts/systemd/tursim-backup.{service,timer} "$HOME/.config/systemd/user/"
if [ ! -e "$config_dir/restic-password" ]; then
  python3 -c 'from secrets import token_urlsafe; print(token_urlsafe(48))' > "$config_dir/restic-password"
fi
export RESTIC_REPOSITORY="$HOME/.local/share/tursim-backup/repository"
export RESTIC_PASSWORD_FILE="$config_dir/restic-password"
if [ ! -f "$RESTIC_REPOSITORY/config" ]; then restic init; fi
```

После развёртывания API на VPS укажите его SSH-адрес. В примере замените
`vps.example.com` и `root` на действующие адрес и логин.

```bash
export TURSIM_BACKUP_HOST=root@vps.example.com
printf 'TURSIM_BACKUP_HOST=%s\n' "$TURSIM_BACKUP_HOST" > "$config_dir/config"
bash "$backup_home/scripts/backup-tursim.sh" backup
bash "$backup_home/scripts/backup-tursim.sh" verify
systemctl --user daemon-reload
systemctl --user enable --now tursim-backup.timer
```

Для нестандартной конфигурации SSH или отдельного ключа добавьте
`TURSIM_BACKUP_SSH_CONFIG` или `TURSIM_BACKUP_IDENTITY` в
`~/.config/tursim-backup/config`. Для ручной проверки экспортируйте те же
переменные. SSH использует уже проверенный ключ хоста из
`known_hosts` и работает без интерактивного запроса пароля.

Таймер запускается ежедневно на машине с копиями. Если она выключена,
пропущенный запуск выполняется при следующем запуске пользовательского
таймера. Ошибки видны в `journalctl --user -u tursim-backup.service`.
Храните пароль Restic также в отдельном защищённом месте. Без него
копии восстановить нельзя.

SQLite создаёт согласованный снимок каждого файла через механизм online backup,
включая данные из WAL. Restic шифрует архив перед записью. Команда `verify`
восстанавливает оба файла во временный каталог, проверяет целостность и
обязательные таблицы и удаляет временные файлы. Рабочие базы при этом не
меняются. Для аварийного восстановления выберите один снимок Restic для
обеих баз и используйте SQL-файлы из одного архива `/tursim-sqlite.tar`.

## Маршруты

- `GET /health` — состояние сервера и факт настройки каталога без значения токена.
- `GET /api/catalog/categories` — категории и страны SDK-каталога поставщика.
- `GET /api/catalog/esims/{esim_id}/tariffs` — тарифы выбранного направления
  из SDK; параметр должен быть UUID из каталога.
- `POST /api/checkout/summary` — расчёт тарифа; после входа возвращает серверный `quote_id`.
- `POST /api/orders` — принимает только `quote_id`, создаёт заказ и возвращает ссылку кассы.
- `GET /api/orders` — покупки текущего аккаунта с пагинацией.
- `GET /api/orders/{id}` — состояние платежа и данные установки выданной eSIM.
- `GET /api/orders/{id}/qr` — приватный файл QR для сохранения/отправки, только после выдачи и оплаты.
- `/docs` — Swagger собственного приложения; `/openapi.json` — контракт API.

Сервер выпускает ClientToken через `POST /v1/partner/client-tokens` с партнёрским
Bearer и UUID в `Idempotency-Key`, затем вызывает `GET /v1/sdk/esims`
с ClientToken в Bearer и `X-Publishable-Key`. Токен хранится в памяти процесса,
переиспользуется и обновляется перед истечением; при ошибке истечения SDK
чтение повторяется один раз с новым токеном. Одновременные обращения разделяют выпуск.

SDK-поля `items`, `country`, `name` преобразуются в `esims`, `country_iso2`,
`display_name`, чтобы сохранить контракт мобильного приложения.
Возвращаются поля собственного контракта: `title`, `esims`, `id`, `country_iso2`,
`display_name`, `image_url`, `min_price_amount`, `min_price_currency` и метаданные
пагинации, если они есть. Минимальная цена и валюта передаются без пересчёта.
Ошибки и неизвестные поля поставщика не пересылаются клиенту.

Тарифы загружаются через `GET /v1/sdk/esims/{id}/tariffs` с той же серверной
сессией чтения. В контракт входят страна, ID и название тарифа, объём, срок,
цена/валюта, флаг выгодного предложения и нормализованный признак безлимита.
Несовпадение ID страны в ответе считается ошибкой поставщика. Схема тарифов —
`packages/shared/contracts/tariffs.schema.json`.

При отсутствии любого из двух ключей сервер возвращает 503, при таймауте — 504,
при отказе доступа поставщика, некорректном ответе или другой ошибке — 502.
Маршрут чтения каталога доступен приложению без партнёрского ключа.

Выбор базы данных ещё не подтверждён; для чтения категорий база не требуется.
`ESIM_CATALOG_EXTERNAL_USER_ID` (по умолчанию `tursim-catalog`) задаёт служебную
идентичность только для каталога. Покупки используют отдельные пользовательские
SDK-сессии `tursim-user:<UUID аккаунта>`. Ключи и ClientToken клиенту не возвращаются.
Котировки, ключи повторов и принадлежность заказов сохраняются локально в SQLite;
файл `ORDERS_DATABASE_PATH` необходимо сохранять между перезапусками.
Настройки кассы, ограничения, сценарий и проверки: [checkout.md](../../docs/checkout.md).

## Копилка

Для тестового запуска установите `SAVINGS_CASHBACK_START_AT` в формате ISO 8601
с часовым поясом и перезапустите API. Бонусы начисляются по настроенному в админке проценту на известные приложению
заказы в RUB, созданные с указанного момента. Фоновая сверка работает в процессе API,
а журнал хранится в той же базе `ORDERS_DATABASE_PATH`.
Личный код приглашения создаётся после подтверждения email, сохраняется в базе заказов и остаётся прежним при повторном входе. При открытии экрана приглашения ранее зарегистрированному пользователю без кода сервер автоматически создаёт его.
Условия начислений и ограничения описаны в [savings-sdd.md](../../docs/savings-sdd.md).

## Проверка и контракты

```bash
npm run test:api
npm run contracts
```

Контракты экспортируются в `packages/shared/contracts`. При изменении моделей
обновляйте JSON Schema, OpenAPI, TypeScript-типы и клиентский код согласованно.
`requirements.lock` фиксирует проверенные версии, включая зависимости тестов.

Детали интеграции и результаты проверки: [catalog-api.md](../../docs/catalog-api.md).

## Вход по коду из письма

Добавлены маршруты /api/auth/email/send-code, /api/auth/email/verify,
/api/auth/refresh, /api/auth/logout и GET /api/me. SQLite используется только
для локальной проверки, SMTP настраивается серверными переменными окружения.
Подробности и команды Windows: [email-auth.md](../../docs/email-auth.md).

## Заявки на появление тарифов

Авторизованный пользователь сохраняет и отменяет заявки через
`/api/me/coverage-subscriptions`; используется подтверждённая почта аккаунта
и существующая локальная база авторизации. Для отправки нужно отдельно запустить:

```bash
apps/api/.venv/bin/python -m app.coverage_worker --watch
```

Настройки SMTP берутся только из серверного `.env`. Процесс проверяет каталог
и реальные тарифы раз в час, отправляет разовое письмо. Без `--watch` — одна
проверка. Статусы `failed`/`sending` требуют сверки доставки перед повтором.
Подробности и ограничения SDK: [search-2.0.md](../../docs/search-2.0.md).
## Двусторонний чат поддержки

Клиент читает и сохраняет сообщения через `GET` и `POST /api/support/messages`
со своим токеном входа. Пока экран поддержки открыт, клиент проверяет наличие
ответов примерно раз в четыре секунды.

Для проверки без админки задайте случайный серверный `SUPPORT_OPERATOR_TOKEN`
длиной от 32 символов и перезапустите API. Войдите в клиенте и узнайте
`user.id` из `GET /api/me`. Оператор использует свой Bearer-токен и следующие
маршруты.

- `GET /api/support/operator/accounts/{account_id}/messages` — прочитать чат.
- `POST /api/support/operator/accounts/{account_id}/messages` с телом
  `{"text":"Тестовый ответ оператора"}` — ответить клиенту.
- `POST /api/support/operator/accounts/{account_id}/messages/read` с телом
  `{"message_ids":["<UUID>"]}` — отметить видимые сообщения клиента
  прочитанными. Клиент отправляет такую же отметку в `POST /api/support/messages/read`.

Операторский токен задаётся только на сервере и используется в доверенном
инструменте оператора. Пустое значение отключает операторские маршруты.
Ответы видны в открытом чате после очередного обновления. В истории поле
`read_at` содержит время первой отметки от получателя.

Чтобы отправить изображение, добавьте `image_base64` в запрос сообщения клиента
или оператора. Подпись `text` необязательна. Поддерживаются JPEG, PNG и WebP
до 4 МиБ и 16 мегапикселей без анимации. История содержит размеры и тип файла.
Само изображение доступно по защищённому `GET .../messages/{message_id}/image`
в клиентском или операторском API. Файл хранится в SQLite вместе с историей
и удаляется при удалении аккаунта.
