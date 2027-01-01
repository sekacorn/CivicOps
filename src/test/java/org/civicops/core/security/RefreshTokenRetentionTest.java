package org.civicops.core.security;

import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class RefreshTokenRetentionTest {
  private final JdbcTemplate db = mock(JdbcTemplate.class);
  private final Clock clock = Clock.fixed(Instant.parse("2026-09-01T00:00:00Z"), ZoneOffset.UTC);

  @Test
  void configuredGracePeriodMovesCutoffBackFromNow() {
    new RefreshTokenRetention(db, clock, 2).prune();
    verify(db).update(anyString(), eq(Timestamp.from(Instant.parse("2026-08-30T00:00:00Z"))));
  }

  @Test
  void rejectsFutureCutoffAndExcessiveRetention() {
    assertThatIllegalArgumentException().isThrownBy(() -> new RefreshTokenRetention(db, clock, -1));
    assertThatIllegalArgumentException().isThrownBy(() -> new RefreshTokenRetention(db, clock, 91));
  }
}
