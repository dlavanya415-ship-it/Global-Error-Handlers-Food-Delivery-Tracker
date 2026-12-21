package com.delivery.tracker;

import com.delivery.tracker.config.TrackerProperties;
import com.delivery.tracker.model.DeliveryFilterRequest;
import com.delivery.tracker.model.DeliveryRecord;
import com.delivery.tracker.model.DeliveryStatus;
import com.delivery.tracker.model.PageResponse;
import com.delivery.tracker.model.TimingMetadata;
import com.delivery.tracker.repository.DeliveryRepository;
import com.delivery.tracker.service.DeliveryDataSeeder;
import com.delivery.tracker.service.DeliveryService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
class DeliveryPerformanceBenchmarkTest {

    @Autowired
    private DeliveryRepository repository;

    @Autowired
    private DeliveryService deliveryService;

    @Autowired
    private DeliveryDataSeeder seeder;

    @Autowired
    private TrackerProperties properties;

    @Test
    void thirtyFiveThousandRecordBenchmarksStayWithinConfiguredBudgets() {
        assertEquals(35_000, repository.count());

        TimingMetadata seedTiming = seeder.getLastSeedTiming();
        assertTrue(seedTiming.durationMs() <= properties.getPerformance().getSeedBudgetMs(),
                "Seed exceeded budget: " + seedTiming.durationMs() + "ms");

        // Warm-up lookup
        repository.findById("DLV-17500");

        long lookupStart = System.nanoTime();
        assertTrue(repository.findById("DLV-34999").isPresent());
        double lookupMs = (System.nanoTime() - lookupStart) / 1_000_000.0;
        assertTrue(lookupMs <= properties.getPerformance().getLookupBudgetMs(),
                "Lookup exceeded budget: " + lookupMs + "ms");

        DeliveryFilterRequest filter = new DeliveryFilterRequest(
                "ramen", DeliveryStatus.IN_TRANSIT, "Seattle",
                new BigDecimal("10.00"), new BigDecimal("120.00"),
                5, 90, 0, 25, "totalAmount", "desc", false);

        PageResponse<DeliveryRecord> page = deliveryService.findPage(filter, "bench-query-01");
        assertTrue(page.timing().durationMs() <= properties.getPerformance().getQueryBudgetMs(),
                "Query exceeded budget: " + page.timing().durationMs() + "ms");

        var summary = deliveryService.summarize("bench-summary-01");
        assertEquals(35_000L, summary.totalRecords());
        assertTrue(summary.timing().durationMs() <= properties.getPerformance().getSummaryBudgetMs(),
                "Summary exceeded budget: " + summary.timing().durationMs() + "ms");
    }
}
