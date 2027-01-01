package org.civicops.core.admin;

import java.net.URI;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.*;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionalEventListener;

@Service
@EnableAsync
public class Delivery {
  private final JavaMailSender sender;
  private final String from;
  private final String site;

  public Delivery(
      ObjectProvider<JavaMailSender> provider,
      @Value("${spring.mail.host:}") String host,
      @Value("${CIVICOPS_MAIL_FROM:}") String from,
      @Value("${CIVICOPS_SITE_URL:}") String site) {
    this.sender = host.isBlank() ? null : provider.getIfAvailable();
    this.from = from;
    this.site = site.replaceFirst("/$", "");
    if (!site.isBlank()) {
      URI uri = URI.create(site);
      if (uri.getHost() == null
          || uri.getUserInfo() != null
          || uri.getQuery() != null
          || uri.getFragment() != null
          || !("https".equals(uri.getScheme())
              || ("http".equals(uri.getScheme())
                  && java.util.Set.of("localhost", "127.0.0.1").contains(uri.getHost()))))
        throw new IllegalArgumentException("Provide an HTTPS site URL or a loopback test origin");
    }
  }

  public boolean configured() {
    return sender != null && !from.isBlank() && !site.isBlank();
  }

  public boolean send(String email, String subject, String message) {
    if (!configured()) return false;
    var mail = new SimpleMailMessage();
    mail.setFrom(from);
    mail.setTo(email);
    mail.setSubject(subject);
    mail.setText(message);
    try {
      sender.send(mail);
      return true;
    } catch (MailException failure) {
      return false;
    }
  }

  public static final class LinkMail {
    final String email, purpose, token;

    LinkMail(String email, String purpose, String token) {
      this.email = email;
      this.purpose = purpose;
      this.token = token;
    }
  }

  @Async
  @TransactionalEventListener
  public void link(LinkMail link) {
    String subject =
        switch (link.purpose) {
          case "INVITE" -> "Join a CivicOps organization";
          case "VERIFY" -> "Verify your CivicOps email";
          default -> "Reset your CivicOps password";
        };
    if (!send(
        link.email,
        subject,
        subject
            + " using this one-time link. If you did not expect this message, ignore it.\n\n"
            + site
            + "/complete/"
            + link.purpose
            + "#"
            + link.token))
      org.slf4j.LoggerFactory.getLogger(Delivery.class)
          .warn("CivicOps could not deliver an account link. Check mail delivery settings.");
  }

  public boolean alert(String email) {
    return send(
        email,
        "CivicOps update",
        "A new update is available in your CivicOps inbox. Sign in at " + site + "/dashboard");
  }
}
