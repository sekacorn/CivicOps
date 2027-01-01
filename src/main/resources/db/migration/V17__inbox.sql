CREATE TABLE notification_preference (
 organization_id UUID NOT NULL,
 user_id UUID NOT NULL,
 events BOOLEAN NOT NULL DEFAULT true,
 deadlines BOOLEAN NOT NULL DEFAULT true,
 email BOOLEAN NOT NULL DEFAULT false,
 PRIMARY KEY(organization_id,user_id),
 FOREIGN KEY(organization_id,user_id) REFERENCES organization_membership(organization_id,user_id)
);
CREATE TABLE notification (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 organization_id UUID NOT NULL,
 user_id UUID NOT NULL,
 kind VARCHAR(32) NOT NULL CHECK(kind IN ('EVENT_CANCELLED','WAITLIST_PROMOTED','GRANT_DEADLINE')),
 target_id UUID NOT NULL,
 source_key VARCHAR(100) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 read_at TIMESTAMPTZ,
 next_attempt TIMESTAMPTZ,
 attempts INTEGER NOT NULL DEFAULT 0,
 UNIQUE(organization_id,user_id,kind,source_key),
 FOREIGN KEY(organization_id,user_id) REFERENCES organization_membership(organization_id,user_id)
);
CREATE INDEX notification_inbox ON notification(organization_id,user_id,id DESC);
CREATE INDEX notification_pending ON notification(next_attempt) WHERE next_attempt IS NOT NULL;
