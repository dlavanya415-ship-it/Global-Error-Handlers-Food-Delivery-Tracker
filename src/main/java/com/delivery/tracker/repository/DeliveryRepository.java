package com.delivery.tracker.repository;

import com.delivery.tracker.model.DeliveryFilterRequest;
import com.delivery.tracker.model.DeliveryRecord;

import java.util.List;
import java.util.Optional;

public interface DeliveryRepository {
    record QueryResult(List<DeliveryRecord> items, long totalMatches) {}

    Optional<DeliveryRecord> findById(String id);

    QueryResult search(DeliveryFilterRequest filter);

    DeliveryRecord save(DeliveryRecord record);

    boolean deleteById(String id);

    List<DeliveryRecord> findAllSnapshot();

    void replaceAll(List<DeliveryRecord> records);

    void clear();

    int count();
}
