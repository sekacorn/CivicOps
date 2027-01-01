package org.civicops.volunteers.volunteer.dto;

import java.util.UUID;

public record LinkableMember(UUID userId, String firstName, String lastName) {}
