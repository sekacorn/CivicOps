#!/usr/bin/env bash
# Run only on the disposable PostgreSQL container created by the CI job.
set -euo pipefail
db=${1:?Pass the disposable CI container ID}
cd "$(dirname "$0")/../src/main/resources/db/migration"
pg() { docker exec -i "$db" "$@"; }
for name in before_v18 recovered; do
  pg createdb -U civicops "$name"
done
for version in {1..17}; do
  pg psql -Xq -v ON_ERROR_STOP=1 -U civicops -d before_v18 < V"${version}"__*.sql
done
pg psql -Xq -v ON_ERROR_STOP=1 -U civicops -d before_v18 <<'SQL'
INSERT INTO app_user (id, first_name, last_name, email, password_hash)
VALUES (gen_random_uuid(), 'Test', 'Account', 'recovery@example.invalid', 'disabled-fixture');
INSERT INTO refresh_token (id,user_id,token_hash,expires_at)
SELECT gen_random_uuid(),id,'expired',now()-interval '1 hour' FROM app_user;
INSERT INTO refresh_token (id,user_id,token_hash,expires_at,revoked_at,replaced_by_token_id)
SELECT gen_random_uuid(),user_id,'revoked',now()+interval '1 day',now(),id FROM refresh_token;
SQL
pg pg_dump -Fc -U civicops before_v18 | pg pg_restore --exit-on-error -U civicops -d recovered
for name in before_v18 recovered; do
  sql=(psql -Xq -v ON_ERROR_STOP=1 -U civicops -d "$name")
  pg "${sql[@]}" < V18__expired_refresh_tokens.sql
  pg "${sql[@]}" <<'SQL'
DO $$
BEGIN
  IF (SELECT count(*) FROM refresh_token WHERE replaced_by_token_id IS NOT NULL) <> 1
    THEN RAISE EXCEPTION 'Lost rotation history'; END IF;
  DELETE FROM refresh_token WHERE expires_at < now();
  IF (SELECT count(*) FROM refresh_token) <> 1 OR NOT EXISTS (
    SELECT FROM refresh_token WHERE token_hash='revoked'
      AND replaced_by_token_id IS NULL AND revoked_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Revocation not preserved'; END IF;
END $$;
SQL
done
echo "V18 upgrade and restore rehearsal passed"
