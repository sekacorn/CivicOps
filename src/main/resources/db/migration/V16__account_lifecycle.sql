ALTER TABLE app_user ADD COLUMN system_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE app_user ADD COLUMN session_version BIGINT NOT NULL DEFAULT 0;
ALTER TABLE refresh_token ADD COLUMN session_version BIGINT NOT NULL DEFAULT 0;
-- Serialize rare changes affecting the last administrator across all API instances.
CREATE TABLE administration_lock (id INTEGER PRIMARY KEY CHECK (id=1));
INSERT INTO administration_lock VALUES (1);

CREATE TABLE account_link (
 id UUID PRIMARY KEY,
 digest CHAR(64) UNIQUE NOT NULL,
 purpose VARCHAR(10) NOT NULL CHECK (purpose IN ('VERIFY','RESET','INVITE')),
 user_id UUID REFERENCES app_user(id),
 organization_id UUID REFERENCES organization(id),
 role VARCHAR(50),
 email VARCHAR(320) NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL,
 CHECK ((purpose='INVITE' AND organization_id IS NOT NULL AND role IS NOT NULL AND role <> 'SYSTEM_ADMIN' AND user_id IS NULL)
 OR (purpose IN ('VERIFY','RESET') AND user_id IS NOT NULL AND organization_id IS NULL AND role IS NULL))
);
CREATE INDEX link_expiry ON account_link (expires_at);
CREATE UNIQUE INDEX account_pending_link ON account_link(user_id,purpose) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX pending_invite ON account_link(organization_id,email) WHERE purpose='INVITE';
