package com.delivery.tracker.exception;

import org.springframework.http.HttpStatus;

public enum ErrorCode {
    DELIVERY_NOT_FOUND(HttpStatus.NOT_FOUND, "Delivery Not Found", "delivery-not-found"),
    INVALID_QUERY_PARAM(HttpStatus.BAD_REQUEST, "Invalid Query Parameter", "invalid-query-parameter"),
    QUERY_TOO_LONG(HttpStatus.BAD_REQUEST, "Query Exceeds Maximum Length", "query-too-long"),
    INVALID_PAGE_BOUNDS(HttpStatus.BAD_REQUEST, "Pagination Out of Bounds", "invalid-page-bounds"),
    INVALID_FILTER_RANGE(HttpStatus.BAD_REQUEST, "Invalid Filter Range", "invalid-filter-range"),
    INVALID_STATUS_TRANSITION(HttpStatus.CONFLICT, "Invalid Delivery Status Transition", "invalid-status-transition"),
    VALIDATION_FAILED(HttpStatus.BAD_REQUEST, "Request Validation Failed", "validation-failed"),
    TYPE_MISMATCH(HttpStatus.BAD_REQUEST, "Parameter Type Mismatch", "parameter-type-mismatch"),
    MALFORMED_REQUEST_BODY(HttpStatus.BAD_REQUEST, "Malformed JSON Request Body", "malformed-request-body"),
    MISSING_PARAMETER(HttpStatus.BAD_REQUEST, "Missing Required Parameter", "missing-parameter"),
    METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "HTTP Method Not Allowed", "method-not-allowed"),
    RESOURCE_NOT_FOUND(HttpStatus.NOT_FOUND, "Endpoint Not Found", "resource-not-found"),
    DATASET_CAPACITY_EXCEEDED(HttpStatus.CONFLICT, "Dataset Capacity Exceeded", "dataset-capacity-exceeded"),
    PERFORMANCE_BUDGET_EXCEEDED(HttpStatus.SERVICE_UNAVAILABLE, "Performance Budget Exceeded", "performance-budget-exceeded"),
    DATA_STORE_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "Data Store Error", "data-store-error"),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "Unexpected Server Error", "internal-error");

    private final HttpStatus httpStatus;
    private final String title;
    private final String slug;

    ErrorCode(HttpStatus httpStatus, String title, String slug) {
        this.httpStatus = httpStatus;
        this.title = title;
        this.slug = slug;
    }

    public HttpStatus httpStatus() { return httpStatus; }
    public String title() { return title; }
    public String slug() { return slug; }
}
