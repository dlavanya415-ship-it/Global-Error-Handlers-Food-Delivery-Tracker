package com.delivery.tracker.exception;

public class PerformanceBudgetExceededException extends TrackerException {
    public PerformanceBudgetExceededException(String operation, double durationMs, long budgetMs) {
        super(
                ErrorCode.PERFORMANCE_BUDGET_EXCEEDED,
                String.format(java.util.Locale.ROOT,
                        "Operation '%s' exceeded its latency budget (%.3fms > %dms).",
                        operation, durationMs, budgetMs)
        );
    }
}
