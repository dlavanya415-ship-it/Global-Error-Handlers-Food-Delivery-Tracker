package com.delivery.tracker.service;

import com.delivery.tracker.config.TrackerProperties;
import com.delivery.tracker.exception.ErrorCode;
import com.delivery.tracker.exception.FieldViolation;
import com.delivery.tracker.exception.InvalidQueryParameterException;
import com.delivery.tracker.model.DeliveryFilterRequest;
import com.delivery.tracker.model.DeliveryStatus;
import com.delivery.tracker.repository.InMemoryDeliveryRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Performs strict upfront input validation before any repository scan executes.
 */
@Service
public class InputValidationService {

    private static final Pattern ID_PATTERN = Pattern.compile("^[A-Za-z0-9-]+$");
    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\p{Cntrl}]");

    private final TrackerProperties properties;

    public InputValidationService(TrackerProperties properties) {
        this.properties = properties;
    }

    public String validateDeliveryId(String rawId) {
        if (rawId == null || rawId.isBlank()) {
            throw new InvalidQueryParameterException("id", "BLANK_ID", "Delivery ID must not be blank.");
        }
        String trimmed = rawId.trim();
        if (trimmed.length() > properties.getMaxIdLength()) {
            throw new InvalidQueryParameterException(
                    ErrorCode.INVALID_QUERY_PARAM,
                    "Delivery ID exceeds maximum length of " + properties.getMaxIdLength() + " characters.",
                    List.of(new FieldViolation("id", "MAX_LENGTH",
                            "Length must be <= " + properties.getMaxIdLength() + "."))
            );
        }
        if (!ID_PATTERN.matcher(trimmed).matches()) {
            throw new InvalidQueryParameterException(
                    "id", "INVALID_FORMAT",
                    "Delivery ID may only contain letters, digits, and hyphens.");
        }
        return trimmed;
    }

    public DeliveryFilterRequest validateAndBuildFilter(
            String q,
            String statusRaw,
            String city,
            BigDecimal minAmount,
            BigDecimal maxAmount,
            Integer minEtaMinutes,
            Integer maxEtaMinutes,
            Integer pageRaw,
            Integer sizeRaw,
            String sortByRaw,
            String sortDirRaw,
            boolean strictBounds
    ) {
        List<FieldViolation> violations = new ArrayList<>();
        ErrorCode primaryCode = ErrorCode.INVALID_QUERY_PARAM;

        String cleanQuery = null;
        if (q != null) {
            if (CONTROL_CHARS.matcher(q).find()) {
                violations.add(new FieldViolation("q", "CONTROL_CHARS", "Search query must not contain control characters."));
            }
            String trimmed = q.trim();
            if (!trimmed.isEmpty()) {
                if (trimmed.length() > properties.getMaxQueryLength()) {
                    primaryCode = ErrorCode.QUERY_TOO_LONG;
                    violations.add(new FieldViolation(
                            "q", "MAX_LENGTH",
                            "Query length (" + trimmed.length() + ") exceeds maximum allowed (" + properties.getMaxQueryLength() + ")."
                    ));
                } else {
                    cleanQuery = trimmed;
                }
            }
        }

        DeliveryStatus status = null;
        if (statusRaw != null && !statusRaw.isBlank()) {
            String normalized = statusRaw.trim().toUpperCase(Locale.ROOT);
            try {
                status = DeliveryStatus.valueOf(normalized);
            } catch (IllegalArgumentException ex) {
                violations.add(new FieldViolation(
                        "status", "INVALID_ENUM",
                        "Unsupported status '" + statusRaw.trim() + "'. Allowed: PLACED, PREPARING, PICKED_UP, IN_TRANSIT, DELIVERED, CANCELLED."
                ));
            }
        }

        String cleanCity = null;
        if (city != null && !city.isBlank()) {
            if (CONTROL_CHARS.matcher(city).find() || city.trim().length() > 50) {
                violations.add(new FieldViolation("city", "INVALID_CITY", "City filter must be 1-50 printable characters."));
            } else {
                cleanCity = city.trim();
            }
        }

        if (minAmount != null && (minAmount.compareTo(BigDecimal.ZERO) < 0 || minAmount.compareTo(properties.getMaxAmount()) > 0)) {
            violations.add(new FieldViolation("minAmount", "OUT_OF_RANGE",
                    "minAmount must be between 0 and " + properties.getMaxAmount() + "."));
        }
        if (maxAmount != null && (maxAmount.compareTo(BigDecimal.ZERO) < 0 || maxAmount.compareTo(properties.getMaxAmount()) > 0)) {
            violations.add(new FieldViolation("maxAmount", "OUT_OF_RANGE",
                    "maxAmount must be between 0 and " + properties.getMaxAmount() + "."));
        }
        if (minAmount != null && maxAmount != null && minAmount.compareTo(maxAmount) > 0) {
            primaryCode = ErrorCode.INVALID_FILTER_RANGE;
            violations.add(new FieldViolation("minAmount", "RANGE_INVERTED",
                    "minAmount must be less than or equal to maxAmount."));
        }

        if (minEtaMinutes != null && (minEtaMinutes < 0 || minEtaMinutes > properties.getMaxEtaMinutes())) {
            violations.add(new FieldViolation("minEtaMinutes", "OUT_OF_RANGE",
                    "minEtaMinutes must be between 0 and " + properties.getMaxEtaMinutes() + "."));
        }
        if (maxEtaMinutes != null && (maxEtaMinutes < 0 || maxEtaMinutes > properties.getMaxEtaMinutes())) {
            violations.add(new FieldViolation("maxEtaMinutes", "OUT_OF_RANGE",
                    "maxEtaMinutes must be between 0 and " + properties.getMaxEtaMinutes() + "."));
        }
        if (minEtaMinutes != null && maxEtaMinutes != null && minEtaMinutes > maxEtaMinutes) {
            primaryCode = ErrorCode.INVALID_FILTER_RANGE;
            violations.add(new FieldViolation("minEtaMinutes", "RANGE_INVERTED",
                    "minEtaMinutes must be less than or equal to maxEtaMinutes."));
        }

        int page = pageRaw == null ? 0 : pageRaw;
        if (page < 0 || page > properties.getMaxPageNumber()) {
            primaryCode = ErrorCode.INVALID_PAGE_BOUNDS;
            violations.add(new FieldViolation("page", "OUT_OF_BOUNDS",
                    "page must be between 0 and " + properties.getMaxPageNumber() + "."));
        }

        int size = sizeRaw == null ? properties.getDefaultPageSize() : sizeRaw;
        if (size < 1 || size > properties.getMaxPageSize()) {
            primaryCode = ErrorCode.INVALID_PAGE_BOUNDS;
            violations.add(new FieldViolation("size", "OUT_OF_BOUNDS",
                    "size must be between 1 and " + properties.getMaxPageSize() + "."));
        }

        String sortBy = (sortByRaw == null || sortByRaw.isBlank()) ? "createdAt" : sortByRaw.trim();
        if (!InMemoryDeliveryRepository.isValidSortField(sortBy)) {
            violations.add(new FieldViolation("sortBy", "INVALID_SORT_FIELD",
                    "Unsupported sortBy '" + sortBy + "'. Allowed: createdAt, updatedAt, totalAmount, etaMinutes, distanceKm, orderNumber, city, status."));
        }

        String sortDir = (sortDirRaw == null || sortDirRaw.isBlank()) ? "desc" : sortDirRaw.trim().toLowerCase(Locale.ROOT);
        if (!sortDir.equals("asc") && !sortDir.equals("desc")) {
            violations.add(new FieldViolation("sortDir", "INVALID_SORT_DIR", "sortDir must be 'asc' or 'desc'."));
        }

        if (!violations.isEmpty()) {
            throw new InvalidQueryParameterException(
                    primaryCode,
                    "One or more query parameters are invalid.",
                    violations
            );
        }

        return new DeliveryFilterRequest(
                cleanQuery, status, cleanCity,
                minAmount, maxAmount, minEtaMinutes, maxEtaMinutes,
                page, size, sortBy, sortDir, strictBounds
        );
    }
}
