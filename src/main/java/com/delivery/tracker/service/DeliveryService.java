package com.delivery.tracker.service;

import com.delivery.tracker.config.TrackerProperties;
import com.delivery.tracker.exception.DatasetCapacityExceededException;
import com.delivery.tracker.exception.DeliveryNotFoundException;
import com.delivery.tracker.exception.ErrorCode;
import com.delivery.tracker.exception.FieldViolation;
import com.delivery.tracker.exception.InvalidQueryParameterException;
import com.delivery.tracker.exception.InvalidStatusTransitionException;
import com.delivery.tracker.model.CreateDeliveryRequest;
import com.delivery.tracker.model.DeliveryFilterRequest;
import com.delivery.tracker.model.DeliveryRecord;
import com.delivery.tracker.model.DeliveryStatus;
import com.delivery.tracker.model.DeliverySummaryResponse;
import com.delivery.tracker.model.PageResponse;
import com.delivery.tracker.model.TimingMetadata;
import com.delivery.tracker.repository.DeliveryRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicInteger;

@Service
public class DeliveryService {

    private final DeliveryRepository repository;
    private final TrackerProperties properties;
    private final InputValidationService validator;
    private final AtomicInteger idSequence = new AtomicInteger(35_001);

    public DeliveryService(
            DeliveryRepository repository,
            TrackerProperties properties,
            InputValidationService validator) {
        this.repository = repository;
        this.properties = properties;
        this.validator = validator;
    }

    public PageResponse<DeliveryRecord> findPage(DeliveryFilterRequest filter, String correlationId) {
        long t0 = System.nanoTime();
        DeliveryRepository.QueryResult result = repository.search(filter);
        int totalPages = computeTotalPages(result.totalMatches(), filter.size());

        if (filter.strictBounds() && filter.page() > 0 && filter.page() >= totalPages) {
            String hint = totalPages == 0
                    ? "Dataset is empty; only page 0 is allowed."
                    : "Valid pages are 0 through " + (totalPages - 1) + ".";
            throw new InvalidQueryParameterException(
                    ErrorCode.INVALID_PAGE_BOUNDS,
                    "Page index " + filter.page() + " is out of range.",
                    List.of(new FieldViolation("page", "OUT_OF_RANGE", hint)));
        }

        TimingMetadata timing = TimingMetadata.fromNanos(
                t0, properties.getPerformance().getQueryBudgetMs(), "query");
        return PageResponse.of(
                result.items(), filter.page(), filter.size(), result.totalMatches(),
                filter.sortBy(), filter.sortDir(), correlationId, timing);
    }

    public DeliveryRecord findById(String rawId) {
        String id = validator.validateDeliveryId(rawId);
        return repository.findById(id).orElseThrow(() -> new DeliveryNotFoundException(id));
    }

    public DeliveryRecord create(CreateDeliveryRequest req) {
        if (repository.count() >= properties.getMaxDatasetCapacity()) {
            throw new DatasetCapacityExceededException(properties.getMaxDatasetCapacity());
        }
        int next = idSequence.getAndIncrement();
        Instant now = Instant.now();
        DeliveryRecord rec = new DeliveryRecord(
                String.format("DLV-%05d", next),
                String.format("ORD-2026-%06d", next),
                req.customerName().trim(),
                req.restaurantName().trim(),
                req.courierName().trim(),
                req.city().trim(),
                req.cuisine().trim(),
                DeliveryStatus.PLACED,
                req.totalAmount().setScale(2, RoundingMode.HALF_UP),
                req.etaMinutes(),
                Math.round(req.distanceKm() * 10.0) / 10.0,
                now,
                now);
        return repository.save(rec);
    }

    public DeliveryRecord transitionStatus(String rawId, DeliveryStatus target) {
        String id = validator.validateDeliveryId(rawId);
        DeliveryRecord existing = repository.findById(id)
                .orElseThrow(() -> new DeliveryNotFoundException(id));
        if (!existing.status().canTransitionTo(target)) {
            throw new InvalidStatusTransitionException(id, existing.status(), target);
        }
        return repository.save(existing.withStatus(target, Instant.now()));
    }

    public void remove(String rawId) {
        String id = validator.validateDeliveryId(rawId);
        if (!repository.deleteById(id)) {
            throw new DeliveryNotFoundException(id);
        }
    }

    public DeliverySummaryResponse summarize(String correlationId) {
        long t0 = System.nanoTime();
        List<DeliveryRecord> rows = repository.findAllSnapshot();
        Map<String, Long> statusTotals = new LinkedHashMap<>();
        for (DeliveryStatus status : DeliveryStatus.values()) {
            statusTotals.put(status.name(), 0L);
        }
        Map<String, Long> cityTotals = new TreeMap<>();
        BigDecimal sumAmount = BigDecimal.ZERO;
        long sumEta = 0L;
        long active = 0L;

        for (DeliveryRecord r : rows) {
            statusTotals.merge(r.status().name(), 1L, Long::sum);
            cityTotals.merge(r.city(), 1L, Long::sum);
            sumAmount = sumAmount.add(r.totalAmount());
            if (r.status() != DeliveryStatus.DELIVERED && r.status() != DeliveryStatus.CANCELLED) {
                sumEta += r.etaMinutes();
                active++;
            }
        }

        BigDecimal avgAmt = rows.isEmpty()
                ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP)
                : sumAmount.divide(BigDecimal.valueOf(rows.size()), 2, RoundingMode.HALF_UP);
        double avgEta = active == 0 ? 0.0 : Math.round((sumEta * 10.0) / active) / 10.0;
        TimingMetadata timing = TimingMetadata.fromNanos(
                t0, properties.getPerformance().getSummaryBudgetMs(), "summary");
        return new DeliverySummaryResponse(
                rows.size(), statusTotals, cityTotals, avgAmt, avgEta, correlationId, timing);
    }

    private static int computeTotalPages(long total, int size) {
        return total == 0 ? 0 : (int) Math.ceil((double) total / size);
    }
}
