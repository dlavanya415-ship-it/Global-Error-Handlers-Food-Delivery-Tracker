package com.delivery.tracker.model;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record CreateDeliveryRequest(
        @NotBlank(message = "Customer name is required")
        @Size(min = 2, max = 80, message = "Customer name must be between 2 and 80 characters")
        String customerName,

        @NotBlank(message = "Restaurant name is required")
        @Size(min = 2, max = 100, message = "Restaurant name must be between 2 and 100 characters")
        String restaurantName,

        @NotBlank(message = "Courier name is required")
        @Size(min = 2, max = 80, message = "Courier name must be between 2 and 80 characters")
        String courierName,

        @NotBlank(message = "City is required")
        @Size(min = 2, max = 50, message = "City must be between 2 and 50 characters")
        String city,

        @NotBlank(message = "Cuisine is required")
        @Size(min = 2, max = 40, message = "Cuisine must be between 2 and 40 characters")
        String cuisine,

        @NotNull(message = "Total amount is required")
        @DecimalMin(value = "1.00", message = "Total amount must be at least 1.00")
        @DecimalMax(value = "10000.00", message = "Total amount cannot exceed 10000.00")
        BigDecimal totalAmount,

        @Min(value = 5, message = "ETA must be at least 5 minutes")
        @Max(value = 300, message = "ETA cannot exceed 300 minutes")
        int etaMinutes,

        @DecimalMin(value = "0.1", message = "Distance must be at least 0.1 km")
        @DecimalMax(value = "50.0", message = "Distance cannot exceed 50.0 km")
        double distanceKm
) {
}
