package org.civicops.core.security;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RefreshTokenRetention {
  private final JdbcTemplate db;
  private final Clock clock;
  private final Duration retention;

  public RefreshTokenRetention(
      JdbcTemplate db,
      Clock clock,
      @Value("${civicops.security.expired-refresh-retention-days:0}") int days) {
    if (days < 0 || days > 90) {
      throw new IllegalArgumentException("Expired refresh retention must be 0 to 90 days");
    }
    this.db = db;
    this.clock = clock;
    this.retention = Duration.ofDays(days);
  }

  @Scheduled(cron = "30 * * * * *", zone = "UTC")
  @Transactional
  public void prune() {
    // Keep revoked tokens through their original expiry for reuse detection.
    db.update(
        """
        DELETE FROM refresh_token WHERE id IN (
          SELECT id FROM refresh_token WHERE expires_at <= ?
          ORDER BY expires_at LIMIT 1000 FOR UPDATE SKIP LOCKED
        )
        """,
        Timestamp.from(clock.instant().minus(retention)));
  }
}
