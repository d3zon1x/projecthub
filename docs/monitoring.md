# Monitoring and logs

Every HTTP request and every SQL statement it runs is written to stdout as one log line. All lines of a
request carry the same `request_id`, so one request can be followed from the HTTP call down to the
database and back.

## Request ID

- Each request gets a `request_id`: the caller's `X-Request-ID` header if it is 1 to 64 characters of
  `A-Z a-z 0-9 -`, otherwise a new UUID4.
- The response always carries it back in `X-Request-ID`, including on errors.
- Inside the API it lives in a context variable, so every log line written while the request runs
  (HTTP line, SQL lines, warnings from services) includes it. Lines written outside a request have
  `"request_id": null`.

## What a line contains

Every line (JSON format):

| Field | Meaning |
| --- | --- |
| `timestamp` | UTC, ISO 8601 with milliseconds, e.g. `2026-12-01T00:10:42.159Z` |
| `level` | `DEBUG`, `INFO`, `WARNING`, `ERROR` |
| `logger` | `app.http` (requests), `app.sql` (statements), or the module that logged |
| `message` | Human-readable summary |
| `request_id` | The request's ID, or `null` outside a request |
| `exception` | Stack trace, only on error lines |

The HTTP line (`logger: app.http`), written once the response has been sent completely (streamed AI
answers included):

| Field | Meaning |
| --- | --- |
| `method` | `GET`, `POST`, … |
| `path` | The path without its query string; share and invitation tokens in the path appear as `{token}` |
| `status` | Response status code |
| `duration_ms` | Time from the request to the last byte of the response (work done after it, such as sending an email, is not included) |
| `user_id` | The signed-in user, `null` for anonymous requests |
| `db_queries`, `db_ms` | Number of SQL statements the request ran and their total time |

Requests with a status of 500 or more are logged at `WARNING`. An unhandled exception adds an `ERROR`
line with the stack trace and the same `request_id`; the client gets only
`{"detail": "Internal server error"}`.

The SQL line (`logger: app.sql`, only with `LOG_SQL=true`):

| Field | Meaning |
| --- | --- |
| `statement` | The SQL with its placeholders (`%(title)s`), on one line; values are never logged |
| `duration_ms` | Time the database took |
| `rowcount` | Rows returned or changed (`-1` when it does not apply, e.g. `SAVEPOINT`) |

## What is never logged

Request and response bodies, headers other than `X-Request-ID`, query strings, passwords, access
tokens, verification and reset tokens, share and invitation tokens, and SQL parameter values. Database
errors are created with hidden parameters, so a stack trace does not reveal values either. uvicorn's
own access log (which includes query strings) is turned off, and `httpx` only logs warnings, because it
writes the full URL of every outgoing request. Tests capture the log output during sign-up, sign-in,
email verification and shared links, and check that none of these values appear.

## Settings

| Variable | Values | Default | docker-compose (dev) |
| --- | --- | --- | --- |
| `LOG_FORMAT` | `json`, `text` | `text` | `json` |
| `LOG_LEVEL` | `DEBUG`, `INFO`, `WARNING`, `ERROR` | `INFO` | `INFO` |
| `LOG_SQL` | `true`, `false` | `false` | `true` |

Tests and CI never turn `LOG_SQL` on, except for the tests of SQL logging itself. `db_queries` and `db_ms`
are counted even when `LOG_SQL` is off.

## Health

- `GET /health`: liveness only (the process answers); used by the container health check.
- `GET /api/v1/health`: the app and a database ping. No sign-in needed; no versions, hosts or
  credentials in the answer.

```json
{"status": "ok", "database": "ok", "database_latency_ms": 1.4}
```

When the database cannot be reached (connection timeout 5 s), the answer is `503`:

```json
{"status": "unavailable", "database": "down", "database_latency_ms": null}
```

## Example: creating a page

One `POST /api/v1/projects/1/pages` (the long `SELECT` column lists are shortened here):

```json
{"timestamp": "2026-12-01T00:10:42.134Z", "level": "INFO", "logger": "app.sql", "message": "SQL", "request_id": "demo-create-page", "statement": "SELECT users.id, users.login, … FROM users WHERE users.id = %(pk_1)s::INTEGER", "duration_ms": 1.67, "rowcount": 1}
{"timestamp": "2026-12-01T00:10:42.140Z", "level": "INFO", "logger": "app.sql", "message": "SQL", "request_id": "demo-create-page", "statement": "SELECT project_members.role FROM project_members WHERE project_members.project_id = %(project_id_1)s::INTEGER AND project_members.user_id = %(user_id_1)s::INTEGER", "duration_ms": 1.2, "rowcount": 1}
{"timestamp": "2026-12-01T00:10:42.152Z", "level": "INFO", "logger": "app.sql", "message": "SQL", "request_id": "demo-create-page", "statement": "INSERT INTO pages (project_id, parent_id, title, content_md, position, revision, created_by, updated_by, deleted_at) VALUES (%(project_id)s::INTEGER, %(parent_id)s::INTEGER, %(title)s::VARCHAR, … ) RETURNING pages.id, pages.created_at, pages.updated_at", "duration_ms": 2.04, "rowcount": 1}
{"timestamp": "2026-12-01T00:10:42.159Z", "level": "INFO", "logger": "app.http", "message": "POST /api/v1/projects/1/pages 201", "request_id": "demo-create-page", "method": "POST", "path": "/api/v1/projects/1/pages", "status": 201, "duration_ms": 153.4, "user_id": 1, "db_queries": 7, "db_ms": 10.7}
```

The same lines in `LOG_FORMAT=text`:

```text
2026-12-01T00:10:42.159Z INFO    app.http [demo-create-page] POST /api/v1/projects/1/pages 201 method=POST path=/api/v1/projects/1/pages status=201 duration_ms=153.4 user_id=1 db_queries=7 db_ms=10.7
```

## Demo

Run these from `backend/` (the Compose file reads `.env.dev`, as `make up` does).

1. Start the stack and add the demo users (`demo` / `alex`, password `demo-password`):

   ```bash
   make up
   make seed
   ```

2. In a second terminal, follow the API's log as readable JSON. `jq -R 'fromjson? // empty'` skips the
   few plain-text lines printed before the app starts:

   ```bash
   docker compose --env-file .env.dev logs -f --no-log-prefix api | jq -R 'fromjson? // empty'
   ```

   The container health check calls `/health` every 10 seconds. To hide those lines:

   ```bash
   docker compose --env-file .env.dev logs -f --no-log-prefix api | jq -R 'fromjson? | select(.path != "/health")'
   ```

3. Send a request with your own ID and see it in the response header:

   ```bash
   curl -i -H 'X-Request-ID: demo-1' http://localhost:8000/api/v1/health
   ```

4. Create a page and follow it through the log:

   ```bash
   TOKEN=$(curl -s http://localhost:8000/api/v1/auth/login -H 'Content-Type: application/json' -d '{"login":"demo","password":"demo-password"}' | jq -r .access_token)
   ```

   ```bash
   PROJECT_ID=$(curl -s http://localhost:8000/api/v1/projects -H "Authorization: Bearer $TOKEN" | jq '.[0].id')
   ```

   ```bash
   curl -i http://localhost:8000/api/v1/projects/$PROJECT_ID/pages -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -H 'X-Request-ID: demo-create-page' -d '{"title":"Meeting notes"}'
   ```

   Only that request's lines:

   ```bash
   docker compose --env-file .env.dev logs --no-log-prefix api | jq -R 'fromjson? | select(.request_id == "demo-create-page")'
   ```

5. Show the change in the database:

   ```bash
   docker compose --env-file .env.dev exec db psql -U projecthub -d projecthub -c "SELECT id, title, created_by, created_at FROM pages ORDER BY id DESC LIMIT 5;"
   ```

6. Stop the database for a moment to see the status endpoint report it:

   ```bash
   docker compose --env-file .env.dev stop db
   curl -i http://localhost:8000/api/v1/health
   docker compose --env-file .env.dev start db
   ```
