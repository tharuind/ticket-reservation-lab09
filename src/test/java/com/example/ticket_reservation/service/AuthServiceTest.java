package com.example.ticket_reservation.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.password.PasswordEncoder;
import com.example.ticket_reservation.exception.ApiException;
import com.example.ticket_reservation.model.AppUser;
import com.example.ticket_reservation.model.ReservationStatus;
import com.example.ticket_reservation.model.Role;
import com.example.ticket_reservation.repository.ReservationRepository;
import com.example.ticket_reservation.repository.UserRepository;
import com.example.ticket_reservation.security.JwtService;

class AuthServiceTest {
    private final UserRepository userRepository = mock(UserRepository.class);
    private final ReservationRepository reservationRepository = mock(ReservationRepository.class);
    private final AuthService authService = new AuthService(
            userRepository,
            mock(PasswordEncoder.class),
            mock(AuthenticationManager.class),
            mock(JwtService.class),
            reservationRepository);

    @Test
    void deleteUserRejectsAccountWithConfirmedReservations() {
        AppUser customer = new AppUser("customer", "encoded", "Sample Customer", Role.CUSTOMER);
        when(userRepository.findById("customer-id")).thenReturn(Optional.of(customer));
        when(reservationRepository.existsByCustomerUsernameAndStatus("customer", ReservationStatus.CONFIRMED))
                .thenReturn(true);

        assertThatThrownBy(() -> authService.deleteUser("customer-id", "admin"))
                .isInstanceOf(ApiException.class)
                .hasMessage("A user with confirmed reservations cannot be deleted")
                .extracting("status")
                .isEqualTo(HttpStatus.CONFLICT);
        verify(userRepository, never()).delete(customer);
    }

    @Test
    void deleteUserRejectsCurrentAdministrator() {
        AppUser admin = new AppUser("admin", "encoded", "System Administrator", Role.ADMIN);
        when(userRepository.findById("admin-id")).thenReturn(Optional.of(admin));

        assertThatThrownBy(() -> authService.deleteUser("admin-id", "admin"))
                .isInstanceOf(ApiException.class)
                .hasMessage("You cannot delete your own account")
                .extracting("status")
                .isEqualTo(HttpStatus.CONFLICT);
        verify(reservationRepository, never())
                .existsByCustomerUsernameAndStatus("admin", ReservationStatus.CONFIRMED);
        verify(userRepository, never()).delete(admin);
    }
}
