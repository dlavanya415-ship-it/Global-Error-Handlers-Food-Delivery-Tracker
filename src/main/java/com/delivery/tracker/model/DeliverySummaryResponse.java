package com.delivery.tracker.model;

import java.math.BigDecimal;
import java.util.Map;

public record DeliverySummaryResponse(
        long totalRecords,
        Map<String, Long> byStatus,
        Map<String, Long> byCity,
        BigDecimal averageOrderAmount,
        double averageEtaMinutes,
        String correlationId,
        TimingMetadata timing
) {
}
