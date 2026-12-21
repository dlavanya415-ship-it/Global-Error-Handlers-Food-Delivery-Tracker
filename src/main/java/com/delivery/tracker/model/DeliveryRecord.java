package com.delivery.tracker.model;

import java.math.BigDecimal;
import java.time.Instant;

public record DeliveryRecord(
        String id,
        String orderNumber,
        String customerName,
        String restaurantName,
        String courierName,
        String city,
        String cuisine,
        DeliveryStatus status,
        BigDecimal totalAmount,
        int etaMinutes,
        double distanceKm,
        Instant createdAt,
        Instant updatedAt
) {
    public DeliveryRecord withStatus(DeliveryStatus newStatus, Instant updatedTimestamp) {
        return new DeliveryRecord(
                id,
                orderNumber,
                customerName,
                restaurantName,
                courierName,
                city,
                cuisine,
                newStatus,
                totalAmount,
                newStatus == DeliveryStatus.DELIVERED ? 0 : etaMinutes,
                distanceKm,
                createdAt,
                updatedTimestamp
        );
    }
}
