# Runbook’и системы деплоя

Каждый шаг выполняется только после разрешения владельца. **СТОП** — условие, при котором дальше не идти.
Обозначения: `HOST` — SSH-алиас администратора (сейчас `mamago-prod`); команды запускаются из корня репозитория на проверенном коммите.

## 0. Немедленные меры для действующего бота (без новой системы)

```bash
ssh HOST 'cd /opt/mamago/scripts && chmod 600 deploy_bot.py deploy_bot.py*bak* deploy_bot.py.2* && rm -rf __pycache__'
```

`__pycache__` создаётся заново. Копии не удаляются. Контроль: бот отвечает на `/start`. **СТОП:** бот не отвечает → `chmod 640` и разбор.
До установки новой системы не пользоваться кнопками PROD без необходимости; включить в Telegram облачный пароль (2FA).

## 1. Первичная установка (текущий сервер)

Предусловия: PR влит, CI зелёный, не идёт деплой. Шаги 1–8 не затрагивают работающий бот и контейнеры.

**Предусловие по правам:** `/opt/mamago/dev` сейчас `777`. Исполнитель отказывается работать с каталогом или файлом Compose, доступным на запись всем: любой локальный пользователь мог бы подменить то, что запускает Docker. Исправление (отдельное разрешение; сначала убедиться, что в каталог никто, кроме `user`, не пишет):

```bash
ssh -t HOST 'sudo chmod o-w /opt/mamago/dev && find /opt/mamago/dev /opt/mamago/prod -maxdepth 1 -perm -o+w -ls'
```

1. Пользователи. Домашний каталог исполнителя принадлежит root, чтобы он не мог переписать свои `authorized_keys`:

```bash
ssh -t HOST 'sudo useradd --system --home /var/lib/mamago-deploy-bot --shell /usr/sbin/nologin mamago-bot && sudo useradd --system --create-home --shell /bin/sh -G docker mamago-exec && h=$(getent passwd mamago-exec | cut -d: -f6) && sudo chown root:root "$h" && sudo chmod 755 "$h" && sudo install -d -m 755 "$h/.ssh" && sudo install -m 644 /dev/null "$h/.ssh/authorized_keys" && sudo install -d -m 700 -o mamago-exec "$h/.docker"'
```

2. Код в свой домашний каталог, не в `/tmp` (там другой локальный пользователь может заранее создать каталог):

```bash
rsync -a --delete --exclude __pycache__ scripts/release/deploybot/ HOST:deploybot-install/
```

3. Установка под root. Настроенные файлы повторный запуск не перезаписывает (`cp -n`):

```bash
ssh -t HOST 'cd deploybot-install && sudo install -d -m 755 /opt/mamago-deploy /etc/mamago-deploy /etc/mamago-deploy/releases && sudo rm -rf /opt/mamago-deploy/mamago_deploy && sudo cp -r mamago_deploy /opt/mamago-deploy/ && sudo install -m 755 gate deploy-uat-dev.sh switch-bot.sh set-secret.sh /opt/mamago-deploy/ && sudo cp -r systemd requirements.txt /opt/mamago-deploy/ && sudo chown -R root:root /opt/mamago-deploy && sudo chmod -R go-w /opt/mamago-deploy && sudo install -m 644 releases/*.migrations /etc/mamago-deploy/releases/ && sudo cp -n examples/host.legacy.json /etc/mamago-deploy/host.json && sudo cp -n examples/registry.json /etc/mamago-deploy/registry.json && sudo chmod 644 /etc/mamago-deploy/*.json && sudo install -d -o mamago-exec -m 750 /var/lib/mamago-deploy && sudo install -m 644 systemd/tmpfiles-mamago-deploy.conf /etc/tmpfiles.d/mamago-deploy.conf && sudo systemd-tmpfiles --create /etc/tmpfiles.d/mamago-deploy.conf && sudo python3 -m venv /opt/mamago-deploy/venv && sudo /opt/mamago-deploy/venv/bin/pip install -r requirements.txt'
```

Манифесты релизов (`releases/*.json`) намеренно **не** устанавливаются: каждый релиз добавляется отдельно после решения владельца (§8).

4. Доступ исполнителя к Compose и `.env` (ACL, владелец и режим не меняются):

```bash
ssh -t HOST 'for e in dev prod; do sudo setfacl -m u:mamago-exec:rx /opt/mamago/$e && sudo setfacl -m u:mamago-exec:r /opt/mamago/$e/docker-compose.yml && sudo setfacl -m u:mamago-exec:rw /opt/mamago/$e/.env; done'
```

Для DEV сервис app читает и `.env.dev-cron`: дать на него `r`. Если `.env` когда-нибудь пересоздаётся (`sed -i`, копирование), ACL пропадает и preflight это покажет. Доступ к GHCR: `sudo -u mamago-exec docker login ghcr.io` с отдельным токеном `read:packages`.
**СТОП:** `sudo -u mamago-exec docker compose --project-directory /opt/mamago/dev -f /opt/mamago/dev/docker-compose.yml config -q` завершается ошибкой.

5. Ключи по одному на окружение и закрепление host key:

```bash
ssh -t HOST 'sudo install -d -m 700 -o mamago-bot /etc/mamago-deploy/keys && for e in dev prod; do sudo -u mamago-bot ssh-keygen -q -t ed25519 -N "" -f /etc/mamago-deploy/keys/legacy-$e; done && echo "127.0.0.1 $(cut -d" " -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)" | sudo tee /etc/mamago-deploy/keys/known_hosts'
```

Публичные ключи добавить в `authorized_keys` исполнителя (файл root, `644`) по образцу `systemd/authorized_keys.example`. Если в `sshd_config` есть `AllowUsers`/`AllowGroups`, `mamago-exec` туда нужно добавить (изменение SSH — отдельное разрешение).

6. Ключ подписи бэкапов (на Mac) и `allowed_signers`:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/mamago_uat_backup -C uat-backup
```

```bash
echo "uat-backup $(cat ~/.ssh/mamago_uat_backup.pub)" | ssh -t HOST 'sudo tee /etc/mamago-deploy/allowed_signers >/dev/null'
```

7. `/etc/mamago-deploy/access.json`: `{"owner_ids": [ВАШ_ID]}`, `644`, владелец root.
8. Секреты (§2), затем проверка исполнителя без бота:

```bash
ssh -t HOST 'cd /opt/mamago-deploy && sudo -u mamago-exec python3 -E -s -B -m mamago_deploy.executor identify dev && sudo -u mamago-exec python3 -E -s -B -m mamago_deploy.executor status dev'
```

**СТОП:** `host_id` не `legacy` или статус не совпадает с реальностью.
9. Переключение бота — §3.

## 2. Перенос секретов

Вводятся владельцем с клавиатуры на сервере, не через чат, историю или аргументы. Пустое значение не записывается:

```bash
ssh -t HOST 'sudo /opt/mamago-deploy/set-secret.sh bot_token'
```

```bash
ssh -t HOST 'sudo /opt/mamago-deploy/set-secret.sh ghcr_token'
```

## 3. Переключение на новую версию бота

```bash
ssh -t HOST 'sudo /opt/mamago-deploy/switch-bot.sh switch'
```

Скрипт:
1. сохраняет действующий unit в `mamago-bot.service.legacy` (новым unit не перезаписывает);
2. **до остановки бота** запускает самопроверку в той же песочнице systemd, тем же пользователем и с теми же credentials: конфигурация, секреты, ключи, host key, gate каждого окружения;
3. переключает, ждёт начала polling и проверяет, что сервис не перезапускается, нет `409 Conflict` и старого процесса;
4. при любой ошибке сам возвращает прежний unit и проверяет, что он поднялся.

Контроль после `SWITCHED`: `/start`, `/uat_status`, статус PROD в Telegram.
**СТОП:** `pre-check failed` (ничего не изменено) — исправить причину; `CRITICAL: the previous bot did not come back` — `journalctl -u mamago-bot`, затем §4. Прерывание SSH переключению не мешает; после пропажи питания проверить `systemctl status mamago-bot`.

## 4. Откат бота

```bash
ssh -t HOST 'sudo /opt/mamago-deploy/switch-bot.sh rollback'
```

Старые `deploy_bot.py` и `deploy.sh` не менялись. После ротации токена старому боту нужен новый токен в его исходнике — поэтому ротацию делать после подтверждения новой версии. Остальные шаги установки (пользователи, файлы, ACL) на работу старого бота не влияют и откатывать их не обязательно.

## 5. Ротация Telegram-токена

Только после того как новая версия проработала без замечаний. Перерыв — меньше минуты.
1. BotFather → `/revoke` → новый токен (старый перестаёт работать сразу).
2. §2 только для `bot_token`; `sudo systemctl restart mamago-bot`; при перезапуске старые нажатия отбрасываются.
3. Контроль `/start`. **СТОП:** `401 Unauthorized` в журнале → токен введён с ошибкой, повторить.
4. Копии со старым токеном остаются до отдельного разрешения на удаление; после отзыва токен в них недействителен.

## 6. Ротация GitHub-токена

1. GitHub → Settings → Developer settings → Tokens: посмотреть scopes действующего токена (это и есть проверка прав).
2. Создать новый: боту достаточно `read:packages` (список версий). Исполнителю для `docker login` — отдельный `read:packages`. `write`, `repo`, `delete` не нужны.
3. §2 для `ghcr_token`, перезапуск бота, проверить «Обновить до последней» на DEV (до подтверждения не нажимать).
4. Отозвать старый токен. **СТОП перед отзывом:** убедиться, что его не использует `docker login` на сервере и CI.

## 7. Подтверждение бэкапов

Бэкап не старше 24 ч (PROD — 6 ч). После решения владельца о подготовке релиза успешные автоматические проверки целостности архивов, контрольных сумм и восстановления в изолированной БД являются достаточным доказательством для подготовки подписанной аттестации: повторное ручное подтверждение результата владельцем не требуется (решение 10.12.2026). Использовать только разрешённый штатный путь подписи. Если проверка не прошла или разрешённая подпись недоступна — СТОП. Финальное подтверждение деплоя PROD остаётся исключительно за владельцем в Telegram.

Preflight показывает результат проверки подписанной аттестации и точный срок
действия (UTC). Локальный дамп до миграций отмечается как запланированный;
факт его создания подтверждает отчёт выполненной операции.

**Решение по резервированию Hoster.by (07.12.2026):** поддержка подтвердила
автоматические полные копии VPS на инфраструктуре провайдера, расписание
ежедневно в 18:08 по Минску, хранение двух копий по 100 ГБ на момент ответа.
Это занятый объём, а не подтверждённый лимит и не S3 API. Расписание и
удержание копий управляются в личном кабинете. Полная копия VPS сама по себе
не является подписанной аттестацией конкретного релиза.

Новый режим деплоя по расписанию бэкапов отложен: отдельный producer,
формат подписи и второй execution path в Deploy Bot пока не добавляются.
Текущий strict-регламент, проверка SHA/digest, миграций, подтверждение PROD
и локальный дамп сохраняются без изменений. Не выдавать неподтверждённое
восстановление за PASS. Для дальнейшего упрощения сначала отдельно согласовать
способ проверяемого внешнего восстановления (на изолированной инфраструктуре,
не на постоянном рабочем Mac), затем минимальный контракт интеграции.
Никаких изменений расписания провайдера или PROD в рамках этой задачи.


```bash
bash scripts/release/deploybot/make-backup-attestation.sh <db.sql.gz> <media.tar.gz> ~/.ssh/mamago_uat_backup <id контейнера БД> rc3-uat dev legacy --restore-check-passed
```

Передать `backup.manifest` и `.sig` в `/var/lib/mamago-deploy/dev/attestation/` (читаемы `mamago-exec`).
ID контейнера: `ssh HOST 'docker inspect --format "{{.Id}}" dev-db-1'`.

**Ротация копий на Mac (решение владельца 10.12.2026).** Постоянно хранить одну последнюю проверенную копию PROD (БД и медиа), временно — предыдущую и новую. Ежедневное резервирование остаётся у Hoster.by; не создавать отдельное расписание ежедневных копий на Mac. Не ослаблять проверку восстановления, подпись, лимит 6 часов или предмиграционный дамп. Копии DEV, других проектов, старые неидентифицированные архивы и копии, удерживаемые для расследования инцидента, не удаляются автоматически.

Новые копии создавать в отдельном приватном каталоге `~/mamago-backups/prod-managed/pending-<UTC timestamp>` (права 0700 на корень и каталог копии), с именами `db.sql.gz` и `media.tar.gz`. После проверки восстановления в изолированной БД и штатного создания `backup.manifest` и `backup.manifest.sig` использовать доверенный локальный файл allowed_signers (тот же доверенный публичный ключ владельца, что на сервере) и digest утверждённого релиза:

```bash
python3 scripts/release/deploybot/rotate-prod-backup.py \
  --root "$HOME/mamago-backups/prod-managed" \
  --candidate pending-20261210T101737Z \
  --allowed-signers "$HOME/.ssh/mamago-backup-allowed-signers" \
  --expected-digest "sha256:<approved digest>"
```

Команда проверяет подпись, среду PROD/hoster, свежесть, размер и SHA-256 обоих архивов, затем атомарно обновляет указатель `current`. Только после его записи на диск более старые проверенные наборы перемещаются в приватный namespace `.cleanup-verified-...` с предварительно сохранённым журналом разрешения очистки (inode каталога и исходных файлов) и очищаются без рекурсивного обхода или перехода по ссылкам. Путь итоговой копии печатается для передачи аттестации на сервер. При ошибке до переключения указателя прежняя копия сохраняется; при прерванной очистке повторно запустить команду с именем нового `verified-...` набора (если он уже просрочен, подготовить новый свежий проверенный набор). Частично удалённые `.cleanup-verified-...` наборы будут обработаны после проверки новой актуальной копии. В каталогах наборов допустимы только предусмотренные файлы, без `.DS_Store`, ссылок и других метаданных; посторонние записи корня вне `verified-...` и специального namespace очистки не удаляются. Если найден неизвестный файл внутри набора, невалидная подпись или более свежий набор, остановиться и разобраться, не обходить проверку. Старые копии вне управляемого каталога требуют отдельной инвентаризации и переноса/очистки, только после успешной проверки новой копии. Удерживаемые для инцидента копии не помещать в управляемый каталог. Не передавать приватный ключ скрипту ротации, не отправлять содержимое архивов в логи или GitHub.


## 8. Preflight, DEV, UAT, PROD

| Задача | Действие | Контрольная точка | СТОП |
|---|---|---|---|
| Preflight | `/uat_preflight` | все `PASS` | любой `FAIL` |
| DEV «последняя» | DEV → Обновить до последней | в отчёте верные SHA, digest | миграции «unknown» и нет уверенности в них |
| UAT | `/uat_deploy` → кнопка | `✅ Успешно`, `/uat_status` показывает Build ID | `❌` или `⚠️` |
| PROD | манифест релиза на хосте → PROD → Утверждённые релизы → кнопка → ввести код | хост, SHA, digest, миграции, откат | что-либо не совпадает с решением о релизе |

Манифест PROD: копия `releases/rc3-uat.json` со своими `id`, `environments: ["prod"]`, `mode: "standard"`, тегом `prod-N`, digest и списком миграций; кладётся владельцем в `/etc/mamago-deploy/releases/`. RC3 на PROD не разрешён.

**RC3 `f79cffbb` и на DEV не разворачивать без нового решения:** в нём платный Boost только у OWNER, а утверждённая политика — OWNER и MANAGER. Манифест `releases/rc3-uat.json` остаётся в репозитории как образец и тестовые данные, на хост он не устанавливается.

Пока на DEV стоит UAT, не запускать старый `deploy.sh dev` и «последнюю версию».
Новый образ на хосте имеет ID, равный digest манифеста (хранилище containerd).

### 8a. Изменение `.env` без нового релиза

`APP_VERSION` в `.env` бот записывает только после успешного pull, миграций, переключения и health, в виде `prod-N@sha256:<digest>`; при откате он возвращает значение предыдущего релиза в том же виде. С digest Docker игнорирует тег и берёт уже проверенный локальный образ, ничего не скачивая из реестра. Доступа к GHCR у root нет и не должно быть: образы скачивает только `mamago-exec`.

Чтобы применить изменённую переменную (например, флаг) к работающему релизу:

```bash
cd /opt/mamago/prod
grep '^APP_VERSION=' .env   # должно быть prod-N@sha256:..., иначе СТОП
docker compose -p prod up -d --no-deps --pull never app worker
curl -s https://mamago.by/api/health
```

**СТОП:** `APP_VERSION` без `@sha256:` (запись старой версией бота) или digest не совпадает с `docker inspect --format '{{.Config.Image}}' prod-app-1`. Тогда не запускать `compose up`, а пересоздать контейнеры с override бота: `docker compose -p prod -f docker-compose.yml -f /var/lib/mamago-deploy/prod/override.yml up -d --no-deps --pull never app worker`, предварительно сверив digest в override с работающим образом.

После правки проверить `getfacl .env`: должна остаться строка `user:mamago-exec:rw-`. Файл, созданный заново (копирование, `mv` бэкапа обратно), её теряет. Preflight бота это тоже покажет («.env is not writable by the executor»); тогда повторить `setfacl` из §1 шага 4.

## 9. Откат приложения

`/uat_rollback` или DEV/PROD → Откат. Меняются только app и worker на предыдущий локальный образ; миграции не откатываются.
**Откат prod-1413 → prod-1356.** Использовать только шаг `business-content-assistant-rollback-v1` с `to_source_sha=a5531a16c9e131b1d49f35ae2803a5f77bfb8ebd` после проверки установленного executor. Шаг выполняется одной транзакцией после остановки app/worker: уведомления переводятся в SYSTEM_INFO без изменения ID, настройки и политики нового типа архивируются в `mamago_ops.assistant_rollback_audit`; существующие настройки не перезаписываются. При ошибке откат запрещён. После возврата на совместимый новый образ восстановление выполняется отдельно, в согласованное окно с остановленными писателями, штатным SQL `ASSISTANT_RESTORE_SQL` из проверенного модуля с параметром `op_id` исходной операции и `psql -v ON_ERROR_STOP=1 --single-transaction`. Конфликты и удалённые пользователи остаются в архиве (UNRESTORED), не перезаписывать актуальные данные. При неудачном переключении на старый образ executor останавливает писателей, выполняет компенсирующее восстановление того же `op_id` штатной транзакцией и возвращает новый образ. Неполное восстановление явно отмечается CRITICAL с идентификатором архива. Повторный откат блокируется при наличии невосстановленных архивных строк; сначала восстановить или согласованно разобрать исходную операцию, не подменять её новым ID. Не считать старый образ совместимым до проверки фактической схемы и сценария.

**СТОП:** «release is not rollback compatible» → не обходить, переходить к §10. Не запускать `docker image prune`: откату нужен локальный образ.

## 10. Восстановление базы (отдельное решение владельца)

Автоматически не выполняется никогда. Теряются данные после дампа.
1. Остановить запись: остановить app и worker этого окружения.
2. Сохранить текущую базу ещё одним дампом.
3. Проверить выбранный дамп восстановлением в отдельный контейнер.
4. Восстановить, проверить число таблиц и миграции, запустить app совместимой версии, `/api/health`.
**СТОП:** шаг 2 или 3 не прошёл.

## 11. Потеря связи

| Ситуация | Что делать | Чего не делать |
|---|---|---|
| `⚠️ РЕЗУЛЬТАТ НЕИЗВЕСТЕН` | `/result`, `/uat_status`; на хосте `deploy-uat-dev.sh result <id>` | повторно деплоить, пока состояние не ясно |
| Нет SSH до хоста | консоль провайдера; проверить `sshd`, firewall, ключи | отключать проверку host key |
| `host key verification failed` | сверить отпечаток через консоль провайдера | принимать новый ключ вслепую |
| Нет VPN (hoster.by) | консоль провайдера; control plane на хосте продолжает работать | открывать публичные порты |
| Нет control plane | на хосте: `deploy-uat-dev.sh`, executor, в крайнем случае `deploy.sh` | запускать второй экземпляр бота, не остановив первый |
| Исполнитель прерван (`unknown`) | `executor.log`, `docker compose ps`, `prisma migrate status` | считать успехом |
| `a one-off container … is still running` | `docker ps --filter label=com.docker.compose.oneoff=True`; дождаться конца миграции и проверить `prisma migrate status` | убивать контейнер миграции, не зная, что он делает |
| `the audit log is damaged` | сохранить копию `audit.jsonl`, сравнить хеши с `journalctl -u mamago-bot` | удалять или править журнал |

## 12. Новый хост и переезд

1. ОС, пользователи, Docker, firewall без новых публичных портов (кроме согласованных 80/443).
2. Проверить с хоста доступ к `ghcr.io`, `api.telegram.org`, `api.github.com`.
3. §1 (шаги 2–5) со своим `host_id` в `host.json`; host key сверить через консоль провайдера.
4. В `registry.json` добавить хост, **не** переключая окружения; проверить `identify`.
5. DEV: свежий дамп и медиа → восстановление → тот же digest → `status` и `preflight` → изменить `registry.json` → DNS.
6. Перенос бота: на старом `systemctl disable --now mamago-bot`, затем на новом `enable --now`.
7. Откат переезда: вернуть `registry.json` и DNS; старые тома не удалять до подтверждения стабильности.
**СТОП на любом шаге:** не прошла проверка восстановления; `preflight` не зелёный; два активных бота.
