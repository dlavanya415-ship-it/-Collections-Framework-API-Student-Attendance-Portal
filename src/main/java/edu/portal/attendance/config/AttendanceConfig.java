package edu.portal.attendance.config;

import edu.portal.attendance.exception.ValidationException;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Objects;
import java.util.Properties;

/**
 * Immutable runtime configuration loaded safely from {@code config/attendance.properties}.
 */
public record AttendanceConfig(
        int datasetSize,
        double minAttendanceThreshold,
        int defaultPageSize,
        int maxPageSize,
        int maxQueryLength,
        int maxKeyLength,
        long seedBudgetMs,
        long indexLookupBudgetMs,
        long sortFilterBudgetMs
) {
    public static final Path DEFAULT_CONFIG_PATH = Path.of("config", "attendance.properties");

    private static final int MAX_CONFIG_FILE_BYTES = 64 * 1024;
    private static final int MAX_DATASET_SIZE = 2_000_000;
    private static final int MAX_PAGE_SIZE_LIMIT = 10_000;
    private static final int MAX_TEXT_LIMIT = 512;

    public AttendanceConfig {
        if (datasetSize < 1 || datasetSize > MAX_DATASET_SIZE) {
            throw new ValidationException("attendance.dataset.size must be between 1 and " + MAX_DATASET_SIZE);
        }
        if (!Double.isFinite(minAttendanceThreshold)
                || minAttendanceThreshold < 0.0
                || minAttendanceThreshold > 100.0) {
            throw new ValidationException("attendance.min.threshold must be between 0.0 and 100.0");
        }
        if (maxPageSize < 1 || maxPageSize > MAX_PAGE_SIZE_LIMIT) {
            throw new ValidationException("attendance.page.max.size must be between 1 and " + MAX_PAGE_SIZE_LIMIT);
        }
        if (defaultPageSize < 1 || defaultPageSize > maxPageSize) {
            throw new ValidationException("attendance.page.default.size must be between 1 and maxPageSize");
        }
        if (maxQueryLength < 1 || maxQueryLength > MAX_TEXT_LIMIT) {
            throw new ValidationException("attendance.query.max.length must be between 1 and " + MAX_TEXT_LIMIT);
        }
        if (maxKeyLength < 1 || maxKeyLength > MAX_TEXT_LIMIT) {
            throw new ValidationException("attendance.key.max.length must be between 1 and " + MAX_TEXT_LIMIT);
        }
        if (seedBudgetMs < 1 || indexLookupBudgetMs < 1 || sortFilterBudgetMs < 1) {
            throw new ValidationException("Timing budgets must be positive millisecond values");
        }
    }

    public static AttendanceConfig loadDefault() {
        return load(DEFAULT_CONFIG_PATH);
    }

    public static AttendanceConfig load(Path path) {
        Objects.requireNonNull(path, "Config path must not be null");
        Path normalized = path.toAbsolutePath().normalize();

        if (!Files.exists(normalized, LinkOption.NOFOLLOW_LINKS)) {
            throw new ValidationException("Configuration file does not exist: " + normalized);
        }
        if (!Files.isRegularFile(normalized, LinkOption.NOFOLLOW_LINKS)) {
            throw new ValidationException("Configuration path must be a regular file: " + normalized);
        }
        try {
            long size = Files.size(normalized);
            if (size > MAX_CONFIG_FILE_BYTES) {
                throw new ValidationException("Configuration file exceeds safe size limit of " + MAX_CONFIG_FILE_BYTES + " bytes");
            }
            Properties properties = new Properties();
            try (InputStream in = Files.newInputStream(normalized, LinkOption.NOFOLLOW_LINKS)) {
                properties.load(in);
            }
            return fromProperties(properties);
        } catch (IOException ex) {
            throw new ValidationException("Failed to read configuration file: " + normalized, ex);
        }
    }

    public static AttendanceConfig fromProperties(Properties properties) {
        Objects.requireNonNull(properties, "Properties must not be null");
        return new AttendanceConfig(
                parseInt(properties, "attendance.dataset.size"),
                parseDouble(properties, "attendance.min.threshold"),
                parseInt(properties, "attendance.page.default.size"),
                parseInt(properties, "attendance.page.max.size"),
                parseInt(properties, "attendance.query.max.length"),
                parseInt(properties, "attendance.key.max.length"),
                parseLong(properties, "attendance.budget.seed.ms"),
                parseLong(properties, "attendance.budget.index.lookup.ms"),
                parseLong(properties, "attendance.budget.sort.filter.ms")
        );
    }

    private static String requireProperty(Properties properties, String key) {
        String raw = properties.getProperty(key);
        if (raw == null || raw.isBlank()) {
            throw new ValidationException("Missing or blank configuration property: " + key);
        }
        return raw.trim();
    }

    private static int parseInt(Properties properties, String key) {
        String value = requireProperty(properties, key);
        try {
            return Integer.parseInt(value);
        } catch (NumberFormatException ex) {
            throw new ValidationException("Invalid integer for " + key + ": " + value, ex);
        }
    }

    private static long parseLong(Properties properties, String key) {
        String value = requireProperty(properties, key);
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException ex) {
            throw new ValidationException("Invalid long for " + key + ": " + value, ex);
        }
    }

    private static double parseDouble(Properties properties, String key) {
        String value = requireProperty(properties, key);
        try {
            return Double.parseDouble(value);
        } catch (NumberFormatException ex) {
            throw new ValidationException("Invalid decimal for " + key + ": " + value, ex);
        }
    }
}
