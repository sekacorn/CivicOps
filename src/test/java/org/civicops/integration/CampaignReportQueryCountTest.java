package org.civicops.integration;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.persistence.EntityManagerFactory;
import java.util.UUID;
import org.civicops.donations.reporting.DonationReportingService;
import org.civicops.donations.reporting.dto.CampaignFinancialSummaryResponse;
import org.hibernate.SessionFactory;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@DataJpaTest(
    showSql = false,
    properties = "spring.jpa.properties.hibernate.generate_statistics=true")
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(DonationReportingService.class)
@Testcontainers(disabledWithoutDocker = true)
class CampaignReportQueryCountTest {
  @Container
  static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

  @DynamicPropertySource
  static void databaseProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
  }

  @Autowired private DonationReportingService reports;
  @Autowired private EntityManagerFactory entityManagerFactory;
  @Autowired private JdbcTemplate jdbc;

  @ParameterizedTest
  @ValueSource(ints = {1, 100})
  void reportUsesTwoStatementsRegardlessOfCampaignCount(int count) {
    UUID org = UUID.randomUUID(), other = UUID.randomUUID(), user = UUID.randomUUID();
    jdbc.update(
        """
        insert into app_user (id, first_name, last_name, email, password_hash)
        values (?, 'Test', 'User', 'reporting@example.org', 'unused')
        """,
        user);
    seedCampaigns(org, user, count);
    seedCampaigns(other, user, 1);

    // JDBC fixtures bypass Hibernate. The service reads from a cold persistence context.
    var stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
    stats.clear();
    var rows = reports.byCampaign(org);
    assertThat(stats.getPrepareStatementCount()).isEqualTo(2);
    assertThat(rows).hasSize(count);
    assertThat(rows)
        .extracting(CampaignFinancialSummaryResponse::campaignId)
        .doesNotHaveDuplicates();
    assertThat(rows)
        .filteredOn(row -> row.campaignName().equals("Drive 1"))
        .singleElement()
        .satisfies(
            row -> {
              assertThat(row.donationCount()).isEqualTo(2);
              assertThat(row.amountRaised()).isEqualByComparingTo("75.25");
              assertThat(row.remainingToGoal()).isEqualByComparingTo("24.75");
              assertThat(row.percentageOfGoal()).isEqualByComparingTo("75.25");
            });
    // Drive 2 has only a reversed donation. Drives 3 through 100 have no donations.
    assertThat(rows)
        .filteredOn(row -> !row.campaignName().equals("Drive 1"))
        .hasSize(count - 1)
        .allSatisfy(
            row -> {
              assertThat(row.donationCount()).isZero();
              assertThat(row.amountRaised()).isZero();
              assertThat(row.remainingToGoal()).isEqualByComparingTo("100.00");
              assertThat(row.percentageOfGoal()).isZero();
            });
  }

  private void seedCampaigns(UUID org, UUID user, int count) {
    jdbc.update(
        "insert into organization (id, name, organization_type) values (?, 'Test', 'NONPROFIT')",
        org);
    jdbc.update(
        """
        insert into donation_campaign (id, organization_id, name, goal_amount, status, created_by_user_id)
        select gen_random_uuid(), ?, 'Drive ' || n, 100, 'ACTIVE', ? from generate_series(1, ?) n
        """,
        org,
        user,
        count);
    jdbc.update(
        """
        insert into donation (id, organization_id, campaign_id, amount, anonymous, donation_date,
            payment_method, acknowledgement_status, status, created_by_user_id)
        select gen_random_uuid(), organization_id, id, gift.amount, true, current_date,
            'ACH', 'PENDING', 'RECORDED', created_by_user_id
        from donation_campaign cross join (values (25.25), (50.00)) gift(amount)
        where organization_id = ? and name = 'Drive 1'
        """,
        org);
    jdbc.update(
        """
        insert into donation (id, organization_id, campaign_id, amount, anonymous, donation_date,
            payment_method, acknowledgement_status, status, created_by_user_id,
            reversed_at, reversed_by_user_id, reversal_reason)
        select gen_random_uuid(), organization_id, id, 999, true, current_date,
            'ACH', 'PENDING', 'REVERSED', created_by_user_id,
            current_timestamp, created_by_user_id, 'Duplicate'
        from donation_campaign where organization_id = ? and name in ('Drive 1', 'Drive 2')
        """,
        org);
  }
}
