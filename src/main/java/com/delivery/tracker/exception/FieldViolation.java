package com.delivery.tracker.exception;

public record FieldViolation(
        String field,
        String code,
        String message
) {
}
