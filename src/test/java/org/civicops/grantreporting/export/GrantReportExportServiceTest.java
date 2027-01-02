package org.civicops.grantreporting.export;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.civicops.grantreporting.evidence.*;
import org.civicops.grantreporting.export.GrantReportExportService.ExportDocument;
import org.civicops.grantreporting.report.*;
import org.junit.jupiter.api.Test;

class GrantReportExportServiceTest {
  @Test
  void reportKeepsOneTitleAndAReadableHeadingOutline() {
    var section = mock(GrantReportDtos.SectionResponse.class);
    when(section.title()).thenReturn("Outcomes\r\n# Continuation");
    when(section.generatedContent()).thenReturn("Draft text");
    when(section.finalContent()).thenReturn("Reviewed.\n\n# Example\n<script>ignored</script>");
    String report = render(section, List.of());
    assertThat(report.lines().filter(line -> line.startsWith("#")).toList())
        .containsExactly("# Café Grant Report", "## Outcomes \\# Continuation", "## Evidence");
    assertThat(report)
        .contains("Under review", "Reviewed.", "&lt;script&gt;", "No evidence recorded.")
        .doesNotContain("Draft text", "<script>", "UNDER_REVIEW");
  }

  @Test
  void distinguishesUnreportedValuesFromZeroAndKeepsProvenanceInOneListItem() {
    var section = mock(GrantReportDtos.SectionResponse.class);
    when(section.title()).thenReturn("Results");
    var hours = evidence("Hours", EvidenceValueState.VERIFIED);
    when(hours.numericValue()).thenReturn(BigDecimal.ZERO);
    when(hours.unit()).thenReturn("hours");
    String report =
        render(
            section,
            List.of(
                hours,
                evidence("Meals", EvidenceValueState.MISSING),
                evidence("Tickets", EvidenceValueState.NOT_APPLICABLE)));
    assertThat(report.lines().filter(line -> line.startsWith("- ")).count()).isEqualTo(3);
    assertThat(report)
        .contains(
            "No narrative supplied.",
            "- **Hours:** 0 hours. Source: Food pantry, Register A. Captured: 2026-03-01T00:00:00Z",
            "- **Meals:** Missing.",
            "- **Tickets:** Not applicable.")
        .doesNotContain("null", "NOT_APPLICABLE");
  }

  private static EvidenceDtos.Response evidence(String name, EvidenceValueState state) {
    var row = mock(EvidenceDtos.Response.class);
    when(row.metricLabel()).thenReturn(name);
    when(row.valueState()).thenReturn(state);
    when(row.sourceModule()).thenReturn(EvidenceSourceModule.FOOD_PANTRY);
    when(row.sourceReference()).thenReturn("Register\nA");
    when(row.capturedAt()).thenReturn(Instant.parse("2026-03-01T00:00:00Z"));
    return row;
  }

  private static String render(
      GrantReportDtos.SectionResponse section, List<EvidenceDtos.Response> evidence) {
    return GrantReportExportService.renderMarkdown(
        new ExportDocument(
            UUID.randomUUID(),
            UUID.randomUUID(),
            "Café",
            LocalDate.of(2026, 1, 1),
            LocalDate.of(2026, 2, 28),
            GrantReportStatus.UNDER_REVIEW,
            null,
            null,
            List.of(section),
            evidence));
  }
}
