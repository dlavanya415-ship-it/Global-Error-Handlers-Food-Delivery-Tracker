package com.delivery.tracker.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Generates or validates incoming correlation IDs, populates MDC for structured logs,
 * echoes the correlation header on every response (including errors), and records latency.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class CorrelationIdFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(CorrelationIdFilter.class);
    private static final Pattern SAFE_CORRELATION_ID = Pattern.compile("^[A-Za-z0-9._-]+$");

    public static final String MDC_CORRELATION_ID = "correlationId";
    public static final String MDC_HTTP_METHOD = "httpMethod";
    public static final String MDC_REQUEST_PATH = "requestPath";
    public static final String MDC_DURATION_MS = "durationMs";
    public static final String MDC_ERROR_CODE = "errorCode";
    public static final String REQUEST_ATTR_CORRELATION_ID = "tracker.correlationId";

    private final TrackerProperties properties;

    public CorrelationIdFilter(TrackerProperties properties) {
        this.properties = properties;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        long startNanos = System.nanoTime();
        String headerName = properties.getCorrelationHeader();
        String correlationId = resolveSafeCorrelationId(request.getHeader(headerName));

        request.setAttribute(REQUEST_ATTR_CORRELATION_ID, correlationId);
        response.setHeader(headerName, correlationId);

        MDC.put(MDC_CORRELATION_ID, correlationId);
        MDC.put(MDC_HTTP_METHOD, request.getMethod());
        MDC.put(MDC_REQUEST_PATH, sanitizeForLog(request.getRequestURI()));

        try {
            filterChain.doFilter(request, response);
        } finally {
            double durationMs = (System.nanoTime() - startNanos) / 1_000_000.0;
            String formattedDuration = String.format(java.util.Locale.ROOT, "%.3f", durationMs);
            MDC.put(MDC_DURATION_MS, formattedDuration);
            response.setHeader("X-Execution-Time-Ms", formattedDuration);
            if (!request.getRequestURI().startsWith("/actuator")) {
                log.info("HTTP {} {} completed with status {} in {}ms",
                        request.getMethod(),
                        sanitizeForLog(request.getRequestURI()),
                        response.getStatus(),
                        formattedDuration);
            }
            MDC.clear();
        }
    }

    public String resolveSafeCorrelationId(String incoming) {
        if (incoming == null || incoming.isBlank()) {
            return "req-" + UUID.randomUUID();
        }
        String trimmed = incoming.trim();
        if (trimmed.length() > properties.getMaxCorrelationIdLength()
                || !SAFE_CORRELATION_ID.matcher(trimmed).matches()) {
            // Reject control characters / CRLF / oversized headers and substitute a clean UUID.
            return "req-" + UUID.randomUUID();
        }
        return trimmed;
    }

    private String sanitizeForLog(String value) {
        if (value == null) {
            return "";
        }
        return value.replace('\r', '_').replace('\n', '_').replace('\t', '_');
    }
}
