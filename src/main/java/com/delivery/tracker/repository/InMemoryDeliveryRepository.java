package com.delivery.tracker.repository;

import com.delivery.tracker.model.DeliveryFilterRequest;
import com.delivery.tracker.model.DeliveryRecord;
import com.delivery.tracker.model.DeliveryStatus;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.locks.ReadWriteLock;
import java.util.concurrent.locks.ReentrantReadWriteLock;

/**
 * Thread-safe in-memory repository indexed by ID (O(1)), status bucket, and lowercase city.
 * Uses ReadWriteLock for lock-free concurrent read scaling across 35,000+ records.
 */
@Repository
public class InMemoryDeliveryRepository implements DeliveryRepository {

    private final ReadWriteLock lock = new ReentrantReadWriteLock();
    private final Map<String, DeliveryRecord> byId = new HashMap<>(48_000);
    private final Map<DeliveryStatus, List<DeliveryRecord>> byStatus = new EnumMap<>(DeliveryStatus.class);
    private final Map<String, List<DeliveryRecord>> byCity = new HashMap<>(64);
    private final List<DeliveryRecord> allRecords = new ArrayList<>(48_000);

    private static final Map<String, Comparator<DeliveryRecord>> SORT_COMPARATORS = Map.of(
            "createdAt", Comparator.comparing(DeliveryRecord::createdAt),
            "updatedAt", Comparator.comparing(DeliveryRecord::updatedAt),
            "totalAmount", Comparator.comparing(DeliveryRecord::totalAmount),
            "etaMinutes", Comparator.comparingInt(DeliveryRecord::etaMinutes),
            "distanceKm", Comparator.comparingDouble(DeliveryRecord::distanceKm),
            "orderNumber", Comparator.comparing(DeliveryRecord::orderNumber),
            "city", Comparator.comparing(DeliveryRecord::city, String.CASE_INSENSITIVE_ORDER),
            "status", Comparator.comparing(r -> r.status().name())
    );

    public InMemoryDeliveryRepository() {
        for (DeliveryStatus status : DeliveryStatus.values()) {
            byStatus.put(status, new ArrayList<>());
        }
    }

    @Override
    public Optional<DeliveryRecord> findById(String id) {
        lock.readLock().lock();
        try {
            return Optional.ofNullable(byId.get(id));
        } finally {
            lock.readLock().unlock();
        }
    }

    @Override
    public QueryResult search(DeliveryFilterRequest filter) {
        lock.readLock().lock();
        try {
            if (allRecords.isEmpty()) {
                return new QueryResult(List.of(), 0L);
            }

            List<DeliveryRecord> candidateSource = pickSmallestIndexBucket(filter);
            String normalizedQuery = filter.query() == null ? null : filter.query().toLowerCase(Locale.ROOT);
            String normalizedCity = filter.city() == null ? null : filter.city().toLowerCase(Locale.ROOT);

            List<DeliveryRecord> matched = new ArrayList<>(Math.min(candidateSource.size(), 1024));
            for (DeliveryRecord r : candidateSource) {
                if (filter.status() != null && r.status() != filter.status()) continue;
                if (normalizedCity != null && !r.city().toLowerCase(Locale.ROOT).equals(normalizedCity)) continue;
                if (filter.minAmount() != null && r.totalAmount().compareTo(filter.minAmount()) < 0) continue;
                if (filter.maxAmount() != null && r.totalAmount().compareTo(filter.maxAmount()) > 0) continue;
                if (filter.minEtaMinutes() != null && r.etaMinutes() < filter.minEtaMinutes()) continue;
                if (filter.maxEtaMinutes() != null && r.etaMinutes() > filter.maxEtaMinutes()) continue;
                if (normalizedQuery != null && !matchesQuery(r, normalizedQuery)) continue;
                matched.add(r);
            }

            long total = matched.size();
            if (total == 0) {
                return new QueryResult(List.of(), 0L);
            }

            Comparator<DeliveryRecord> comparator = SORT_COMPARATORS.getOrDefault(
                    filter.sortBy(), SORT_COMPARATORS.get("createdAt"));
            if ("desc".equalsIgnoreCase(filter.sortDir())) {
                comparator = comparator.reversed();
            }
            // Deterministic tie-breaker on ID guarantees stable page windows.
            matched.sort(comparator.thenComparing(DeliveryRecord::id));

            long fromLong = (long) filter.page() * filter.size();
            if (fromLong >= total) {
                return new QueryResult(List.of(), total);
            }
            int from = (int) fromLong;
            int to = (int) Math.min(total, fromLong + filter.size());
            return new QueryResult(List.copyOf(matched.subList(from, to)), total);
        } finally {
            lock.readLock().unlock();
        }
    }

    @Override
    public DeliveryRecord save(DeliveryRecord record) {
        lock.writeLock().lock();
        try {
            DeliveryRecord previous = byId.put(record.id(), record);
            if (previous != null) {
                removeFromSecondaryIndexes(previous);
                int idx = allRecords.indexOf(previous);
                if (idx >= 0) {
                    allRecords.set(idx, record);
                } else {
                    allRecords.add(record);
                }
            } else {
                allRecords.add(record);
            }
            byStatus.computeIfAbsent(record.status(), k -> new ArrayList<>()).add(record);
            byCity.computeIfAbsent(record.city().toLowerCase(Locale.ROOT), k -> new ArrayList<>()).add(record);
            return record;
        } finally {
            lock.writeLock().unlock();
        }
    }

    @Override
    public boolean deleteById(String id) {
        lock.writeLock().lock();
        try {
            DeliveryRecord removed = byId.remove(id);
            if (removed == null) {
                return false;
            }
            allRecords.remove(removed);
            removeFromSecondaryIndexes(removed);
            return true;
        } finally {
            lock.writeLock().unlock();
        }
    }

    @Override
    public List<DeliveryRecord> findAllSnapshot() {
        lock.readLock().lock();
        try {
            return List.copyOf(allRecords);
        } finally {
            lock.readLock().unlock();
        }
    }

    @Override
    public void replaceAll(List<DeliveryRecord> records) {
        lock.writeLock().lock();
        try {
            clearInternal();
            for (DeliveryRecord record : records) {
                byId.put(record.id(), record);
                allRecords.add(record);
                byStatus.computeIfAbsent(record.status(), k -> new ArrayList<>()).add(record);
                byCity.computeIfAbsent(record.city().toLowerCase(Locale.ROOT), k -> new ArrayList<>()).add(record);
            }
        } finally {
            lock.writeLock().unlock();
        }
    }

    @Override
    public void clear() {
        lock.writeLock().lock();
        try {
            clearInternal();
        } finally {
            lock.writeLock().unlock();
        }
    }

    @Override
    public int count() {
        lock.readLock().lock();
        try {
            return byId.size();
        } finally {
            lock.readLock().unlock();
        }
    }

    private void clearInternal() {
        byId.clear();
        allRecords.clear();
        byCity.clear();
        for (DeliveryStatus status : DeliveryStatus.values()) {
            byStatus.get(status).clear();
        }
    }

    private void removeFromSecondaryIndexes(DeliveryRecord record) {
        List<DeliveryRecord> statusBucket = byStatus.get(record.status());
        if (statusBucket != null) {
            statusBucket.remove(record);
        }
        List<DeliveryRecord> cityBucket = byCity.get(record.city().toLowerCase(Locale.ROOT));
        if (cityBucket != null) {
            cityBucket.remove(record);
        }
    }

    private List<DeliveryRecord> pickSmallestIndexBucket(DeliveryFilterRequest filter) {
        List<DeliveryRecord> best = allRecords;
        if (filter.status() != null) {
            List<DeliveryRecord> statusBucket = byStatus.getOrDefault(filter.status(), List.of());
            if (statusBucket.size() < best.size()) {
                best = statusBucket;
            }
        }
        if (filter.city() != null) {
            List<DeliveryRecord> cityBucket = byCity.getOrDefault(filter.city().toLowerCase(Locale.ROOT), List.of());
            if (cityBucket.size() < best.size()) {
                best = cityBucket;
            }
        }
        return best;
    }

    private boolean matchesQuery(DeliveryRecord r, String q) {
        return r.id().toLowerCase(Locale.ROOT).contains(q)
                || r.orderNumber().toLowerCase(Locale.ROOT).contains(q)
                || r.customerName().toLowerCase(Locale.ROOT).contains(q)
                || r.restaurantName().toLowerCase(Locale.ROOT).contains(q)
                || r.courierName().toLowerCase(Locale.ROOT).contains(q)
                || r.city().toLowerCase(Locale.ROOT).contains(q)
                || r.cuisine().toLowerCase(Locale.ROOT).contains(q);
    }

    public static boolean isValidSortField(String field) {
        return field != null && SORT_COMPARATORS.containsKey(field);
    }
}
