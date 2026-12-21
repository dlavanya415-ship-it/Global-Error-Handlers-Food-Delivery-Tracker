package com.delivery.tracker.exception;

import java.util.List;

public class InvalidQueryParameterException extends TrackerException {
    public InvalidQueryParameterException(ErrorCode errorCode, String message, List<FieldViolation> fieldViolations) {
        super(errorCode, message, fieldViolations);
    }

    public InvalidQueryParameterException(String field, String code, String message) {
        super(ErrorCode.INVALID_QUERY_PARAM, message, List.of(new FieldViolation(field, code, message)));
    }
}
