package com.example.ticket_reservation.dto;

import com.example.ticket_reservation.model.Role;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record UserUpdateRequest(
        @NotBlank String fullName,
        @NotNull Role role,
        @Size(min = 8) String password) {
}
