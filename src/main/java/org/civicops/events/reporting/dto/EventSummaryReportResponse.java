package org.civicops.events.reporting.dto;

public record EventSummaryReportResponse(
    long totalEvents,
    long upcomingEvents,
    long openRegistrationEvents,
    long registeredAttendees,
    long waitlistedAttendees,
    long completedEvents,
    long availableSeats,
    long unlimitedEvents,
    long activeWaitlist) {}
