package edu.portal.attendance.validation;

import edu.portal.attendance.exception.ValidationException;

/**
 * Centralized upfront input validation and hygiene utilities.
 * Strips ASCII control characters (0x00-0x1F and 0x7F), enforces length bounds,
 * and clamps pagination parameters cleanly.
 */
public final class InputValidator {
    private static final String CONTROL_CHARS_REGEX = "[\\u0000-\\u001F\\u007F]";

    private InputValidator() {
    }

    /**
     * Removes ASCII control characters and trims surrounding whitespace.
     *
     * @param raw untrusted input string (may be null)
     * @return sanitized non-null string
     */
    public static String stripControlCharacters(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.replaceAll(CONTROL_CHARS_REGEX, "").trim();
    }

    /**
     * Validates a required key (such as a student ID or department code).
     * Rejects null, blank-after-sanitization, and oversized values.
     */
    public static String requireValidKey(String rawKey, int maxLength, String fieldName) {
        if (rawKey == null) {
            throw new ValidationException(fieldName + " must not be null");
        }
        String sanitized = stripControlCharacters(rawKey);
        if (sanitized.isEmpty()) {
            throw new ValidationException(fieldName + " must not be blank");
        }
        if (sanitized.length() > maxLength) {
            throw new ValidationException(
                    fieldName + " exceeds max length of " + maxLength + " characters"
            );
        }
        return sanitized;
    }

    /**
     * Validates an optional search query. Returns an empty string when null or blank.
     * Rejects oversized queries (checked both before and after control-character stripping
     * to prevent memory/CPU abuse from padded payloads).
     */
    public static String validateOptionalQuery(String rawQuery, int maxLength) {
        if (rawQuery == null) {
            return "";
        }
        if (rawQuery.length() > maxLength * 2) {
            throw new ValidationException(
                    "Search query raw payload exceeds safe limit of " + (maxLength * 2) + " characters"
            );
        }
        String sanitized = stripControlCharacters(rawQuery);
        if (sanitized.length() > maxLength) {
            throw new ValidationException(
                    "Search query exceeds max length of " + maxLength + " characters"
            );
        }
        return sanitized;
    }

    /**
     * Validates an attendance percentage within [0.0, 100.0].
     */
    public static double requirePercentage(double value, String fieldName) {
        if (!Double.isFinite(value) || value < 0.0 || value > 100.0) {
            throw new ValidationException(fieldName + " must be a finite number between 0.0 and 100.0");
        }
        return value;
    }

    /**
     * Clamps page size into {@code [1, maxPageSize]}.
     */
    public static int clampPageSize(int requestedPageSize, int defaultPageSize, int maxPageSize) {
        if (requestedPageSize <= 0) {
            return Math.min(Math.max(defaultPageSize, 1), maxPageSize);
        }
        return Math.min(requestedPageSize, maxPageSize);
    }

    /**
     * Clamps a 1-based page number into {@code [1, Math.max(1, totalPages)]}.
     */
    public static int clampPage(int requestedPage, int totalPages) {
        int safeTotalPages = Math.max(1, totalPages);
        if (requestedPage < 1) {
            return 1;
        }
        return Math.min(requestedPage, safeTotalPages);
    }
}
