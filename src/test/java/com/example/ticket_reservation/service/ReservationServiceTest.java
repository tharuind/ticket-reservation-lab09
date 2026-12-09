package com.example.ticket_reservation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import com.example.ticket_reservation.exception.ApiException;
import com.example.ticket_reservation.model.Event;
import com.example.ticket_reservation.model.Reservation;
import com.example.ticket_reservation.model.ReservationStatus;
import com.example.ticket_reservation.repository.EventRepository;
import com.example.ticket_reservation.repository.ReservationRepository;

@ExtendWith(MockitoExtension.class)
class ReservationServiceTest {
    @Mock
    private ReservationRepository reservationRepository;
    @Mock
    private EventRepository eventRepository;
    @Mock
    private EventService eventService;
    @Mock
    private MongoTemplate mongoTemplate;
    @InjectMocks
    private ReservationService reservationService;

    @Test
    void updateTakesAdditionalSeatsAndRecalculatesAmount() {
        Reservation original = reservation("reservation-id", 2);
        Reservation updated = reservation("reservation-id", 4);
        updated.setAmount(new BigDecimal("50.00"));
        Event event = new Event();
        event.setId("event-id");
        event.setTicketPrice(new BigDecimal("12.50"));
        when(reservationRepository.findById("reservation-id")).thenReturn(Optional.of(original));
        when(eventRepository.findById("event-id")).thenReturn(Optional.of(event));
        when(eventService.takeSeats("event-id", 2)).thenReturn(event);
        when(mongoTemplate.findAndModify(
                any(Query.class), any(Update.class), any(FindAndModifyOptions.class), eq(Reservation.class)))
                .thenReturn(updated);

        var result = reservationService.update("reservation-id", 4, "customer", false);

        assertThat(result.seats()).isEqualTo(4);
        assertThat(result.amount()).isEqualByComparingTo("50.00");
        verify(eventService).takeSeats("event-id", 2);
        verify(eventService, never()).releaseSeats(any(), any(Integer.class));
    }

    @Test
    void updateRejectsWhenNotEnoughSeatsAreAvailable() {
        Reservation original = reservation("reservation-id", 2);
        Event event = new Event();
        event.setId("event-id");
        when(reservationRepository.findById("reservation-id")).thenReturn(Optional.of(original));
        when(eventRepository.findById("event-id")).thenReturn(Optional.of(event));
        when(eventService.takeSeats("event-id", 2))
                .thenThrow(new ApiException(org.springframework.http.HttpStatus.CONFLICT, "Not enough seats"));

        assertThatThrownBy(() -> reservationService.update("reservation-id", 4, "customer", false))
                .isInstanceOf(ApiException.class)
                .hasMessage("Not enough seats");
        verify(mongoTemplate, never()).findAndModify(
                any(Query.class), any(Update.class), any(FindAndModifyOptions.class), eq(Reservation.class));
    }

    private Reservation reservation(String id, int seats) {
        Reservation reservation = new Reservation();
        reservation.setId(id);
        reservation.setEventId("event-id");
        reservation.setCustomerUsername("customer");
        reservation.setSeats(seats);
        reservation.setAmount(new BigDecimal("25.00"));
        reservation.setStatus(ReservationStatus.CONFIRMED);
        return reservation;
    }
}
