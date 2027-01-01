package org.civicops.core.audit;

import jakarta.servlet.http.*;
import java.util.*;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.web.servlet.*;
import org.springframework.web.servlet.config.annotation.*;

@Configuration
@EnableScheduling
public class AuditRequests {
  private final AuditLog audit;

  public AuditRequests(AuditLog audit) {
    this.audit = audit;
  }

  @org.springframework.context.annotation.Bean
  WebMvcConfigurer auditWebConfiguration() {
    return new WebMvcConfigurer() {
      @Override
      public void addInterceptors(InterceptorRegistry registry) {
        registry
            .addInterceptor(
                new HandlerInterceptor() {
                  @Override
                  public void afterCompletion(
                      HttpServletRequest req,
                      HttpServletResponse res,
                      Object handler,
                      Exception error) {
                    if (res.getStatus() != 403) return;
                    Object variables =
                        req.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE);
                    Map<?, ?> scope = variables instanceof Map<?, ?> map ? map : Map.of();
                    audit.denied(
                        identifier(scope.get("organizationId")), identifier(scope.get("id")));
                  }

                  private UUID identifier(Object value) {
                    if (!(value instanceof String id)) return null;
                    try {
                      return UUID.fromString(id);
                    } catch (IllegalArgumentException invalid) {
                      return null;
                    }
                  }
                })
            .addPathPatterns("/api/v1/**");
      }
    };
  }
}
