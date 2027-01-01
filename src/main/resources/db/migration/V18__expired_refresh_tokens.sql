-- Rotation can issue a shorter-lived replacement after a TTL change. Deleting it
-- must leave the original token revoked, even if that record has not expired.
CREATE INDEX idx_refresh_token_replacement ON refresh_token(replaced_by_token_id);
ALTER TABLE refresh_token
    DROP CONSTRAINT fk_refresh_token_replacement,
    ADD CONSTRAINT fk_refresh_token_replacement
        FOREIGN KEY (replaced_by_token_id) REFERENCES refresh_token(id) ON DELETE SET NULL;
