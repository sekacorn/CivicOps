package org.civicops.events;

import java.util.UUID;

public record EventCancelled(UUID organizationId, UUID eventId) {}
