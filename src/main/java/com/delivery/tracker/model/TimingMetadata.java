package com.delivery.tracker.model;

public record TimingMetadata(
        long durationNanos,
        double durationMs,
        long budgetMs,
        boolean withinBudget,
        String operation
) {
    public static TimingMetadata fromNanos(long startNanos, long budgetMs, String operation) {
        long elapsed = Math.max(0L, System.nanoTime() - startNanos);
        double ms = Math.round((elapsed / 1_000_000.0) * 1000.0) / 1000.0;
        return new TimingMetadata(elapsed, ms, budgetMs, ms <= budgetMs, operation);
    }
}
