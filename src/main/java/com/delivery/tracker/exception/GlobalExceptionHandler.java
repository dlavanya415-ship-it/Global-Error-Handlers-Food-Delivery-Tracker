package com.delivery.tracker.exception;

import com.delivery.tracker.config.CorrelationIdFilter;
import com.delivery.tracker.config.TrackerProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.time.Instant;
import java.util.List;

/**
 * Centralized @RestControllerAdvice translating domain, validation, HTTP, and database
 * exceptions into RFC 7807 Problem Details envelopes with correlation IDs and safe messages.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private static final MediaType PROBLEM_JSON = MediaType.APPLICATION_PROBLEM_JSON;

    private final TrackerProperties properties;

    public GlobalExceptionHandler(TrackerProperties properties) {
        this.properties = properties;
    }

    @ExceptionHandler(TrackerException.class)
    public ResponseEntity<ErrorEnvelope> handleTrackerException(
            TrackerException ex, HttpServletRequest request) {
        ErrorCode code = ex.getErrorCode();
        String correlationId = resolveCorrelationId(request);
        MDC.put(CorrelationIdFilter.MDC_ERROR_CODE, code.name());

        if (code.httpStatus().is5xxServerError()) {
            log.error("Domain error [{}]: {}", code.name(), ex.getMessage());
        } else {
            log.warn("Domain error [{}]: {}", code.name(), ex.getMessage());
        }

        return buildResponse(code, ex.getMessage(), request, correlationId, ex.getFieldViolations());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorEnvelope> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex, HttpServletRequest request) {
        List<FieldViolation> violations = ex.getBindingResult().getFieldErrors().stream()
                .map(err -> new FieldViolation(
                        err.getField(),
                        err.getCode() == null ? "INVALID" : err.getCode(),
                        err.getDefaultMessage() == null ? "Invalid field value" : err.getDefaultMessage()))
                .toList();
        return logAndBuild(
                ErrorCode.VALIDATION_FAILED,
                "One or more request fields failed validation.",
                request,
                violations,
                false,
                ex
        );
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ErrorEnvelope> handleConstraintViolation(
            ConstraintViolationException ex, HttpServletRequest request) {
        List<FieldViolation> violations = ex.getConstraintViolations().stream()
                .map(v -> new FieldViolation(
                        v.getPropertyPath().toString(),
                        "CONSTRAINT_VIOLATION",
                        v.getMessage()))
                .toList();
        return logAndBuild(
                ErrorCode.VALIDATION_FAILED,
                "One or more request constraints failed validation.",
                request,
                violations,
                false,
                ex
        );
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErrorEnvelope> handleTypeMismatch(
            MethodArgumentTypeMismatchException ex, HttpServletRequest request) {
        String paramName = ex.getName();
        String expectedType = ex.getRequiredType() != null
                ? ex.getRequiredType().getSimpleName()
                : "valid value";
        String detail = "Parameter '" + paramName + "' must be of type " + expectedType + ".";
        return logAndBuild(
                ErrorCode.TYPE_MISMATCH,
                detail,
                request,
                List.of(new FieldViolation(paramName, "TYPE_MISMATCH", detail)),
                false,
                ex
        );
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ErrorEnvelope> handleMissingParam(
            MissingServletRequestParameterException ex, HttpServletRequest request) {
        String detail = "Required parameter '" + ex.getParameterName() + "' is missing.";
        return logAndBuild(
                ErrorCode.MISSING_PARAMETER,
                detail,
                request,
                List.of(new FieldViolation(ex.getParameterName(), "MISSING", detail)),
                false,
                ex
        );
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorEnvelope> handleUnreadableBody(
            HttpMessageNotReadableException ex, HttpServletRequest request) {
        return logAndBuild(
                ErrorCode.MALFORMED_REQUEST_BODY,
                "Request body could not be parsed as valid JSON matching the expected schema.",
                request,
                List.of(),
                false,
                ex
        );
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorEnvelope> handleMethodNotSupported(
            HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
        return logAndBuild(
                ErrorCode.METHOD_NOT_ALLOWED,
                "HTTP method '" + ex.getMethod() + "' is not supported for this endpoint.",
                request,
                List.of(),
                false,
                ex
        );
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ErrorEnvelope> handleNoResourceFound(
            NoResourceFoundException ex, HttpServletRequest request) {
        return logAndBuild(
                ErrorCode.RESOURCE_NOT_FOUND,
                "The requested resource path does not exist.",
                request,
                List.of(),
                false,
                ex
        );
    }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<ErrorEnvelope> handleDataAccess(
            DataAccessException ex, HttpServletRequest request) {
        String correlationId = resolveCorrelationId(request);
        MDC.put(CorrelationIdFilter.MDC_ERROR_CODE, ErrorCode.DATA_STORE_ERROR.name());
        // Log full internal cause server-side only; NEVER echo SQL, table names, or stack traces to clients.
        log.error("Data store failure [correlationId={}]", correlationId, ex);
        return buildResponse(
                ErrorCode.DATA_STORE_ERROR,
                "A storage error occurred while processing the request. Quote correlationId to support.",
                request,
                correlationId,
                List.of()
        );
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorEnvelope> handleUnexpected(
            Exception ex, HttpServletRequest request) {
        String correlationId = resolveCorrelationId(request);
        MDC.put(CorrelationIdFilter.MDC_ERROR_CODE, ErrorCode.INTERNAL_ERROR.name());
        log.error("Unhandled exception [correlationId={}]", correlationId, ex);
        return buildResponse(
                ErrorCode.INTERNAL_ERROR,
                "An unexpected internal error occurred. Quote correlationId to support.",
                request,
                correlationId,
                List.of()
        );
    }

    private ResponseEntity<ErrorEnvelope> logAndBuild(
            ErrorCode code,
            String detail,
            HttpServletRequest request,
            List<FieldViolation> violations,
            boolean serverError,
            Exception ex
    ) {
        String correlationId = resolveCorrelationId(request);
        MDC.put(CorrelationIdFilter.MDC_ERROR_CODE, code.name());
        if (serverError) {
            log.error("Handled error [{}]: {}", code.name(), detail, ex);
        } else {
            log.warn("Handled client error [{}]: {}", code.name(), detail);
        }
        return buildResponse(code, detail, request, correlationId, violations);
    }

    private ResponseEntity<ErrorEnvelope> buildResponse(
            ErrorCode code,
            String detail,
            HttpServletRequest request,
            String correlationId,
            List<FieldViolation> violations
    ) {
        HttpStatus status = code.httpStatus();
        ErrorEnvelope envelope = new ErrorEnvelope(
                properties.getErrorBaseUri() + code.slug(),
                code.title(),
                status.value(),
                detail,
                request.getRequestURI(),
                code.name(),
                correlationId,
                Instant.now(),
                violations
        );

        return ResponseEntity.status(status)
                .contentType(PROBLEM_JSON)
                .header(properties.getCorrelationHeader(), correlationId)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(envelope);
    }

    private String resolveCorrelationId(HttpServletRequest request) {
        Object attr = request.getAttribute(CorrelationIdFilter.REQUEST_ATTR_CORRELATION_ID);
        if (attr instanceof String value && !value.isBlank()) {
            return value;
        }
        String mdc = MDC.get(CorrelationIdFilter.MDC_CORRELATION_ID);
        if (mdc != null && !mdc.isBlank()) {
            return mdc;
        }
        return "req-unknown";
    }
}
