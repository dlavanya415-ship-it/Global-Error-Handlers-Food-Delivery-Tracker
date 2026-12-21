package com.delivery.tracker.model;

import java.math.BigDecimal;

public record DeliveryFilterRequest(
        String query,
        DeliveryStatus status,
        String city,
        BigDecimal minAmount,
        BigDecimal maxAmount,
        Integer minEtaMinutes,
        Integer maxEtaMinutes,
        int page,
        int size,
        String sortBy,
        String sortDir,
        boolean strictBounds
) {
}

