package com.delivery.tracker.exception;

public class DeliveryNotFoundException extends TrackerException {
    public DeliveryNotFoundException(String deliveryId) {
        super(ErrorCode.DELIVERY_NOT_FOUND, "No delivery record found for id '" + deliveryId + "'.");
    }
}
