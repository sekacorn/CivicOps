package org.civicops.volunteers.volunteer.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record LinkVolunteerRequest(@NotNull UUID userId) {}
