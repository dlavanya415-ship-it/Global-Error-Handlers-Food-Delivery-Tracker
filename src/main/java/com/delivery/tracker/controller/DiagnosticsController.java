package com.delivery.tracker.controller;

import com.delivery.tracker.config.TrackerProperties;
import com.delivery.tracker.exception.PerformanceBudgetExceededException;
import com.delivery.tracker.exception.SimulatedDataAccessException;
import com.delivery.tracker.model.TimingMetadata;
import com.delivery.tracker.repository.DeliveryRepository;
import com.delivery.tracker.service.DeliveryDataSeeder;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/diagnostics")
@ConditionalOnProperty(name = "tracker.expose-diagnostics-endpoints", havingValue = "true")
public class DiagnosticsController {

    private final TrackerProperties properties;
    private final DeliveryRepository repository;
    private final DeliveryDataSeeder seeder;

    public DiagnosticsController(
            TrackerProperties properties,
            DeliveryRepository repository,
            DeliveryDataSeeder seeder) {
        this.properties = properties;
        this.repository = repository;
        this.seeder = seeder;
    }

    @GetMapping("/config")
    public Map<String, Object> activeConfig() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("datasetSize", properties.getDatasetSize());
        map.put("currentRecordCount", repository.count());
        map.put("maxDatasetCapacity", properties.getMaxDatasetCapacity());
        map.put("defaultPageSize", properties.getDefaultPageSize());
        map.put("maxPageSize", properties.getMaxPageSize());
        map.put("maxQueryLength", properties.getMaxQueryLength());
        map.put("correlationHeader", properties.getCorrelationHeader());
        map.put("budgetsMs", Map.of(
                "seed", properties.getPerformance().getSeedBudgetMs(),
                "lookup", properties.getPerformance().getLookupBudgetMs(),
                "query", properties.getPerformance().getQueryBudgetMs(),
                "summary", properties.getPerformance().getSummaryBudgetMs(),
                "mutation", properties.getPerformance().getMutationBudgetMs()
        ));
        TimingMetadata lastSeed = seeder.getLastSeedTiming();
        if (lastSeed != null) {
            map.put("lastSeedTiming", lastSeed);
        }
        return map;
    }

    @GetMapping("/simulate-sql-error")
    public void simulateSqlError() {
        throw new SimulatedDataAccessException(
                "PSQLException: ERROR: relation \"delivery_orders_secret\" violates fk_cust_pwd_hash");
    }

    @GetMapping("/simulate-budget-exceeded")
    public void simulateBudgetExceeded() {
        throw new PerformanceBudgetExceededException(
                "query", properties.getPerformance().getQueryBudgetMs() + 42.5,
                properties.getPerformance().getQueryBudgetMs());
    }

    @GetMapping("/simulate-unexpected-error")
    public void simulateUnexpectedError() {
        throw new IllegalStateException("Internal thread pool state corrupted at PoolWorker.java:219");
    }

    @PostMapping("/reset")
    public Map<String, Object> reseed() {
        TimingMetadata timing = seeder.seed(properties.getDatasetSize(), properties.getRandomSeed());
        return Map.of("recordCount", repository.count(), "timing", timing);
    }
}
