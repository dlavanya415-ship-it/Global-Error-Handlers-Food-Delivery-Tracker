package com.delivery.tracker.exception;

public class DatasetCapacityExceededException extends TrackerException {
    public DatasetCapacityExceededException(int maxCapacity) {
        super(
                ErrorCode.DATASET_CAPACITY_EXCEEDED,
                "Delivery dataset has reached its configured capacity limit of " + maxCapacity + " records."
        );
    }
}
