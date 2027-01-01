CREATE TABLE audit_event (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    actor_id UUID,
    organization_id UUID,
    action VARCHAR(64) NOT NULL,
    target_id UUID,
    outcome VARCHAR(12) NOT NULL CHECK (outcome IN ('SUCCESS','DENIED')),
    correlation_id UUID NOT NULL
);
CREATE INDEX audit_by_scope ON audit_event (organization_id, occurred_at DESC, id DESC);
CREATE INDEX audit_by_age ON audit_event (occurred_at);

-- Only the retention task may remove expired rows. Runtime operations never edit history.
CREATE FUNCTION guard_audit_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND OLD.occurred_at < current_setting('civicops.audit_cutoff', true)::timestamptz THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Audit records are append-only';
END;
$$;
CREATE TRIGGER audit_history_immutable BEFORE UPDATE OR DELETE ON audit_event
FOR EACH ROW EXECUTE FUNCTION guard_audit_history();
