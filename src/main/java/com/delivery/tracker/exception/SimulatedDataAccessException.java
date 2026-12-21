package com.delivery.tracker.exception;

import org.springframework.dao.DataAccessException;

/**
 * Simulates a low-level SQL/JDBC failure containing sensitive internal strings so automated
 * tests and diagnostics can prove GlobalExceptionHandler never leaks SQL details to clients.
 */
public class SimulatedDataAccessException extends DataAccessException {
    public SimulatedDataAccessException(String internalSqlMessage) {
        super(internalSqlMessage);
    }
}
