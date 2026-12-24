package edu.portal.attendance.model;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

/**
 * Immutable pagination envelope whose {@code items} list cannot be mutated by callers.
 */
public record PageResult<T>(
        List<T> items,
        int page,
        int pageSize,
        int totalItems,
        int totalPages
) {
    public PageResult {
        Objects.requireNonNull(items, "items must not be null");
        items = Collections.unmodifiableList(new ArrayList<>(items));
    }
}
