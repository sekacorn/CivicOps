package org.civicops.volunteers.support;

import java.util.Set;
import org.civicops.shared.web.SafePageables;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

public final class VolunteerPageables {
  private VolunteerPageables() {}

  public static Pageable allow(Pageable pageable, Set<String> allowed) {
    var safe = SafePageables.allow(pageable, allowed);
    return PageRequest.of(
        safe.getPageNumber(), safe.getPageSize(), safe.getSort().and(Sort.by("id")));
  }
}
