package com.delivery.tracker.service;

import com.delivery.tracker.config.TrackerProperties;
import com.delivery.tracker.model.DeliveryRecord;
import com.delivery.tracker.model.DeliveryStatus;
import com.delivery.tracker.model.TimingMetadata;
import com.delivery.tracker.repository.DeliveryRepository;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * Deterministic generator populating the configured dataset size (default 35,000 records).
 */
@Component
public class DeliveryDataSeeder {

    private static final Logger log = LoggerFactory.getLogger(DeliveryDataSeeder.class);

    private static final String[] CITIES = {
            "Seattle", "Austin", "Chicago", "Denver", "Boston",
            "Portland", "Atlanta", "San Diego", "Minneapolis", "Nashville"
    };
    private static final String[] CUISINES = {
            "Japanese", "Mexican", "Italian", "Thai", "Indian",
            "Mediterranean", "Korean", "American", "Vietnamese", "Bakery"
    };
    private static final String[] RESTAURANTS = {
            "Harbor Noodle Bar", "Cedar Street Tacos", "Trattoria Corso", "Saffron Kitchen",
            "Pine & Hearth", "Bento Foundry", "Olive Branch Grill", "Seoul Spice House",
            "Lantern Pho", "Brioche & Grain", "Copper Kettle", "Redwood Ramen",
            "Mesa Verde Cocina", "Canal Osteria", "Cardamom Room", "Northside Smokehouse"
    };
    private static final String[] FIRST_NAMES = {
            "Maya", "Liam", "Priya", "Noah", "Sofia", "Ethan", "Hana", "David",
            "Elena", "Marcus", "Nora", "Lucas", "Amara", "Owen", "Chloe", "Ravi"
    };
    private static final String[] LAST_NAMES = {
            "Patel", "Chen", "Morales", "Kim", "Bennett", "Okafor", "Rivera", "Sato",
            "Kowalski", "Nguyen", "Singh", "Murphy", "Hassan", "Brooks", "Diaz", "Park"
    };
    private static final DeliveryStatus[] STATUSES = DeliveryStatus.values();

    private final DeliveryRepository repository;
    private final TrackerProperties properties;
    private volatile TimingMetadata lastSeedTiming;

    public DeliveryDataSeeder(DeliveryRepository repository, TrackerProperties properties) {
        this.repository = repository;
        this.properties = properties;
    }

    @PostConstruct
    public void seedOnStartup() {
        if (properties.isSeedOnStartup() && properties.getDatasetSize() > 0) {
            seed(properties.getDatasetSize(), properties.getRandomSeed());
        } else {
            log.info("Startup seeding skipped (seedOnStartup={}, datasetSize={})",
                    properties.isSeedOnStartup(), properties.getDatasetSize());
        }
    }

    public TimingMetadata seed(int count, long randomSeed) {
        long startNanos = System.nanoTime();
        Random rng = new Random(randomSeed);
        Instant anchor = Instant.parse("2026-12-20T18:00:00Z");
        List<DeliveryRecord> batch = new ArrayList<>(count);

        for (int i = 1; i <= count; i++) {
            String id = String.format("DLV-%05d", i);
            String orderNumber = String.format("ORD-2026-%06d", i);
            String customer = FIRST_NAMES[rng.nextInt(FIRST_NAMES.length)] + " "
                    + LAST_NAMES[rng.nextInt(LAST_NAMES.length)];
            String courier = FIRST_NAMES[rng.nextInt(FIRST_NAMES.length)] + " "
                    + LAST_NAMES[rng.nextInt(LAST_NAMES.length)];
            String restaurant = RESTAURANTS[rng.nextInt(RESTAURANTS.length)];
            String city = CITIES[rng.nextInt(CITIES.length)];
            String cuisine = CUISINES[rng.nextInt(CUISINES.length)];

            // Realistic status distribution weighted toward delivered and active orders.
            int roll = rng.nextInt(100);
            DeliveryStatus status;
            if (roll < 42) status = DeliveryStatus.DELIVERED;
            else if (roll < 58) status = DeliveryStatus.IN_TRANSIT;
            else if (roll < 71) status = DeliveryStatus.PICKED_UP;
            else if (roll < 83) status = DeliveryStatus.PREPARING;
            else if (roll < 92) status = DeliveryStatus.PLACED;
            else status = DeliveryStatus.CANCELLED;

            double amountRaw = 11.50 + rng.nextDouble() * 148.50;
            BigDecimal amount = BigDecimal.valueOf(amountRaw).setScale(2, RoundingMode.HALF_UP);
            int eta = status == DeliveryStatus.DELIVERED ? 0 : 8 + rng.nextInt(72);
            double distance = Math.round((0.6 + rng.nextDouble() * 15.4) * 10.0) / 10.0;
            Instant createdAt = anchor.minus(rng.nextInt(60 * 24 * 30), ChronoUnit.MINUTES);
            Instant updatedAt = createdAt.plus(3 + rng.nextInt(45), ChronoUnit.MINUTES);

            batch.add(new DeliveryRecord(
                    id, orderNumber, customer, restaurant, courier, city, cuisine,
                    status, amount, eta, distance, createdAt, updatedAt
            ));
        }

        repository.replaceAll(batch);
        TimingMetadata timing = TimingMetadata.fromNanos(
                startNanos, properties.getPerformance().getSeedBudgetMs(), "seed-" + count);
        this.lastSeedTiming = timing;
        log.info("Seeded {} delivery records in {}ms (budget {}ms, withinBudget={})",
                count, timing.durationMs(), timing.budgetMs(), timing.withinBudget());
        return timing;
    }

    public TimingMetadata getLastSeedTiming() {
        return lastSeedTiming;
    }

    public static String[] getCities() {
        return CITIES.clone();
    }

    public static DeliveryStatus[] getStatuses() {
        return STATUSES.clone();
    }
}
