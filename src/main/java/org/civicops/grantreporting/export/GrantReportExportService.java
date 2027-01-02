package org.civicops.grantreporting.export;

import java.time.*;
import java.util.*;
import org.civicops.grantreporting.evidence.*;
import org.civicops.grantreporting.report.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GrantReportExportService {
  private final GrantReportService reports;

  public GrantReportExportService(GrantReportService r) {
    reports = r;
  }

  @Transactional(readOnly = true)
  public ExportDocument json(UUID org, UUID id, boolean manager) {
    GrantReport report = reports.require(org, id);
    if (!manager && report.getStatus() != GrantReportStatus.FINALIZED)
      throw new org.springframework.security.access.AccessDeniedException(
          "Only finalized reports are readable");
    return new ExportDocument(
        report.getId(),
        report.getGrant().getId(),
        report.getGrant().getGrantName(),
        report.getPeriodStart(),
        report.getPeriodEnd(),
        report.getStatus(),
        report.getGeneratedAt(),
        report.getFinalizedAt(),
        reports.sectionList(org, id, manager),
        reports.evidence(org, id, manager));
  }

  @Transactional(readOnly = true)
  public String markdown(UUID org, UUID id, boolean manager) {
    return renderMarkdown(json(org, id, manager));
  }

  static String renderMarkdown(ExportDocument x) {
    StringBuilder b =
        new StringBuilder("# ")
            .append(inline(x.grantName()))
            .append(" Grant Report\n\n**Reporting period:** ")
            .append(x.periodStart())
            .append(" through ")
            .append(x.periodEnd())
            .append(" (inclusive)\n\n**Status:** ")
            .append(label(x.status()))
            .append("\n\n");
    for (var s : x.sections()) {
      String content = s.finalContent() != null ? s.finalContent() : s.editedContent();
      if (content == null) content = s.generatedContent();
      b.append("## ").append(inline(s.title())).append("\n\n");
      if (content == null || content.isBlank()) b.append("No narrative supplied.\n");
      else content.lines().forEach(line -> b.append(inline(line)).append('\n'));
      b.append('\n');
    }
    b.append("## Evidence\n\n");
    if (x.evidence().isEmpty()) b.append("No evidence recorded.\n");
    for (var e : x.evidence())
      b.append("- **")
          .append(inline(e.metricLabel()))
          .append(":** ")
          .append(
              e.valueState() == EvidenceValueState.VERIFIED
                  ? inline(value(e))
                  : label(e.valueState()))
          .append(". Source: ")
          .append(label(e.sourceModule()))
          .append(", ")
          .append(inline(e.sourceReference()))
          .append(". Captured: ")
          .append(e.capturedAt())
          .append("\n");
    return b.toString();
  }

  private static String label(Enum<?> value) {
    String words = value.name().replace('_', ' ').toLowerCase(Locale.ROOT);
    return Character.toUpperCase(words.charAt(0)) + words.substring(1);
  }

  // Names, references and narrative lines are plain text. Only the template defines headings.
  private static String inline(String text) {
    if (text == null || text.isBlank()) return "";
    return text.strip()
        .replaceAll("\\s+", " ")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replaceAll("([\\\\#*_`\\[\\]~|])", "\\\\$1")
        .replaceFirst("^([-+=])", "\\\\$1");
  }

  private static String value(EvidenceDtos.Response e) {
    if (e.monetaryValue() != null) return "$" + e.monetaryValue().toPlainString();
    if (e.numericValue() != null)
      return e.numericValue().stripTrailingZeros().toPlainString()
          + (e.unit() == null ? "" : " " + e.unit());
    return e.textValue();
  }

  public record ExportDocument(
      UUID reportId,
      UUID grantId,
      String grantName,
      LocalDate periodStart,
      LocalDate periodEnd,
      GrantReportStatus status,
      Instant generatedAt,
      Instant finalizedAt,
      List<GrantReportDtos.SectionResponse> sections,
      List<EvidenceDtos.Response> evidence) {}
}
