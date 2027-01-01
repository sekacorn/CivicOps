package org.civicops.core.admin;

import org.civicops.core.security.CurrentUserProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

@Service
public class PlatformAccess {
  private final JdbcTemplate db;
  private final CurrentUserProvider current;

  public PlatformAccess(JdbcTemplate db, CurrentUserProvider current) {
    this.db = db;
    this.current = current;
  }

  public void require() {
    if (!Boolean.TRUE.equals(
        db.queryForObject(
            "select exists(select 1 from app_user where id=? and active and system_admin)",
            Boolean.class,
            current.currentUserId())))
      throw new AccessDeniedException("Platform administrator required");
  }
}
