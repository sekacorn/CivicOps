package org.civicops.events;

import java.util.UUID;

/** External attendees do not have a user ID. */
public record WaitlistPromoted(
    UUID organizationId, UUID eventId, UUID registrationId, UUID userId) {}
