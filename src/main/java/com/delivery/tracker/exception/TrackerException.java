package com.delivery.tracker.exception;

import java.util.List;

public abstract class TrackerException extends RuntimeException {

    private final ErrorCode errorCode;
    private final List<FieldViolation> fieldViolations;

    protected TrackerException(ErrorCode errorCode, String message) {
        this(errorCode, message, List.of(), null);
    }

    protected TrackerException(ErrorCode errorCode, String message, List<FieldViolation> fieldViolations) {
        this(errorCode, message, fieldViolations, null);
    }

    protected TrackerException(ErrorCode errorCode, String message, List<FieldViolation> fieldViolations, Throwable cause) {
        super(message, cause);
        this.errorCode = errorCode;
        this.fieldViolations = fieldViolations == null ? List.of() : List.copyOf(fieldViolations);
    }

    public ErrorCode getErrorCode() {
        return errorCode;
    }

    public List<FieldViolation> getFieldViolations() {
        return fieldViolations;
    }
}
