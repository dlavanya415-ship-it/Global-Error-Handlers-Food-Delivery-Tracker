package com.delivery.tracker.exception;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.List;

/**
 * RFC 7807 Problem Details compliant JSON error envelope.
 * Never exposes Java stack traces, exception class names, or internal SQL statements.
 */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record ErrorEnvelope(
        String type,
        String title,
        int status,
        String detail,
        String instance,
        String errorCode,
        String correlationId,
        Instant timestamp,
        List<FieldViolation> fieldErrors
) {
}
