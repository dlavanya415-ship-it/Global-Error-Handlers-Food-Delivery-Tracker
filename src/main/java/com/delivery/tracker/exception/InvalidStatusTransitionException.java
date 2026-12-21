package com.delivery.tracker.exception;

import com.delivery.tracker.model.DeliveryStatus;

public class InvalidStatusTransitionException extends TrackerException {
    public InvalidStatusTransitionException(String id, DeliveryStatus from, DeliveryStatus to) {
        super(
                ErrorCode.INVALID_STATUS_TRANSITION,
                "Delivery '" + id + "' cannot transition from " + from + " to " + to + "."
        );
    }
}
