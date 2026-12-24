package edu.portal.attendance.model;

/**
 * Pairs an operation result with its measured duration in nanoseconds via {@link System#nanoTime()}.
 */
public record TimedResult<T>(
        T value,
        long elapsedNanos
) {
    public double elapsedMillis() {
        return elapsedNanos / 1_000_000.0;
    }

    public boolean isWithinBudgetMs(long budgetMs) {
        return elapsedNanos <= budgetMs * 1_000_000L;
    }
}
