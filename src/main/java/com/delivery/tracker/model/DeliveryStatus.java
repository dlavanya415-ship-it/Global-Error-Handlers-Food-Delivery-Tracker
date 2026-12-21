package com.delivery.tracker.model;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

public enum DeliveryStatus {
    PLACED,
    PREPARING,
    PICKED_UP,
    IN_TRANSIT,
    DELIVERED,
    CANCELLED;

    private static final Map<DeliveryStatus, Set<DeliveryStatus>> ALLOWED_TRANSITIONS =
            new EnumMap<>(DeliveryStatus.class);

    static {
        ALLOWED_TRANSITIONS.put(PLACED, EnumSet.of(PREPARING, CANCELLED));
        ALLOWED_TRANSITIONS.put(PREPARING, EnumSet.of(PICKED_UP, CANCELLED));
        ALLOWED_TRANSITIONS.put(PICKED_UP, EnumSet.of(IN_TRANSIT, CANCELLED));
        ALLOWED_TRANSITIONS.put(IN_TRANSIT, EnumSet.of(DELIVERED, CANCELLED));
        ALLOWED_TRANSITIONS.put(DELIVERED, EnumSet.noneOf(DeliveryStatus.class));
        ALLOWED_TRANSITIONS.put(CANCELLED, EnumSet.noneOf(DeliveryStatus.class));
    }

    public boolean canTransitionTo(DeliveryStatus target) {
        return target != null && ALLOWED_TRANSITIONS.getOrDefault(this, Set.of()).contains(target);
    }

    public Set<DeliveryStatus> allowedNextStatuses() {
        return Set.copyOf(ALLOWED_TRANSITIONS.getOrDefault(this, Set.of()));
    }
}
