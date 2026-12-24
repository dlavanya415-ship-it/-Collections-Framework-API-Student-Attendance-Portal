package edu.portal.attendance.service;

import edu.portal.attendance.config.AttendanceConfig;
import edu.portal.attendance.model.AttendanceRecord;
import edu.portal.attendance.model.DepartmentSummary;
import edu.portal.attendance.model.PageResult;
import edu.portal.attendance.model.QueryCriteria;
import edu.portal.attendance.model.SortOrder;
import edu.portal.attendance.model.TimedResult;
import edu.portal.attendance.repository.AttendanceRepository;
import edu.portal.attendance.validation.InputValidator;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.SplittableRandom;
import java.util.TreeMap;

/**
 * Orchestrates seeding, O(1) lookup, secondary-index filtering, sorting,
 * department summarization, and clamped pagination with {@link System#nanoTime()} instrumentation.
 */
public class AttendanceQueryService {
    private static final String[] DEPARTMENTS = {
            "Aerospace", "Biology", "Civil", "ComputerScience", "Economics",
            "Electrical", "Mathematics", "Mechanical", "Physics", "Statistics"
    };
    private static final String[] FIRST_NAMES = {
            "Aarav", "Priya", "Liam", "Maya", "Noah", "Ananya", "Lucas", "Zoe",
            "Ethan", "Kavya", "Mateo", "Hana", "David", "Nadia", "Rohan", "Claire",
            "Daniel", "Sofia", "Arjun", "Elena"
    };
    private static final String[] LAST_NAMES = {
            "Sharma", "Patel", "Carter", "Kim", "Brooks", "Nair", "Silva", "Bennett",
            "Singh", "Ibrahim", "Chen", "Sato", "Okafor", "Murphy", "Verma", "Diaz",
            "Hughes", "Kulkarni", "Rossi", "Park"
    };

    private final AttendanceConfig config;
    private final AttendanceRepository repository;

    public AttendanceQueryService(AttendanceConfig config, AttendanceRepository repository) {
        this.config = Objects.requireNonNull(config, "config must not be null");
        this.repository = Objects.requireNonNull(repository, "repository must not be null");
    }

    /**
     * Deterministically seeds the configured dataset size (default 50,000 records).
     */
    public TimedResult<Integer> seedConfiguredDataset() {
        return seed(config.datasetSize(), 2026_0022L);
    }

    /**
     * Deterministically seeds {@code count} attendance records and measures elapsed nanoseconds.
     */
    public TimedResult<Integer> seed(int count, long randomSeed) {
        if (count < 1) {
            return new TimedResult<>(0, 0L);
        }
        long start = System.nanoTime();
        repository.clear();
        SplittableRandom random = new SplittableRandom(randomSeed);

        for (int i = 1; i <= count; i++) {
            String studentId = String.format(Locale.ROOT, "STU-%06d", i);
            String name = FIRST_NAMES[random.nextInt(FIRST_NAMES.length)]
                    + " "
                    + LAST_NAMES[random.nextInt(LAST_NAMES.length)];
            String dept = DEPARTMENTS[random.nextInt(DEPARTMENTS.length)];
            int totalClasses = 60 + random.nextInt(41); // 60..100 sessions
            int attended;
            int band = random.nextInt(100);
            if (band < 12) {
                // At-risk tail below typical 75% threshold
                attended = (int) Math.floor(totalClasses * (0.48 + random.nextDouble() * 0.26));
            } else if (band < 32) {
                // Borderline range (74%-84%)
                attended = (int) Math.floor(totalClasses * (0.74 + random.nextDouble() * 0.10));
            } else {
                // Healthy attendance (84%-100%)
                attended = (int) Math.floor(totalClasses * (0.84 + random.nextDouble() * 0.16));
            }
            attended = Math.min(totalClasses, Math.max(0, attended));
            repository.save(studentId, AttendanceRecord.of(studentId, name, dept, attended, totalClasses));
        }

        // Prime sorted cache so initial unfiltered reads hit the cached ArrayList.
        repository.findAllSorted();
        long elapsed = System.nanoTime() - start;
        return new TimedResult<>(repository.size(), elapsed);
    }

    /**
     * Performs a validated O(1) HashMap lookup by student ID.
     */
    public TimedResult<Optional<AttendanceRecord>> lookupById(String rawStudentId) {
        String studentId = InputValidator.requireValidKey(rawStudentId, config.maxKeyLength(), "studentId");
        long start = System.nanoTime();
        Optional<AttendanceRecord> match = repository.findById(studentId);
        long elapsed = System.nanoTime() - start;
        return new TimedResult<>(match, elapsed);
    }

    /**
     * Retrieves all records for a department via the secondary {@code Map<String, Set<String>>} index.
     */
    public TimedResult<List<AttendanceRecord>> lookupByDepartment(String rawDepartment) {
        String department = InputValidator.requireValidKey(rawDepartment, config.maxKeyLength(), "department");
        long start = System.nanoTime();
        List<AttendanceRecord> results = repository.findByDepartment(department);
        long elapsed = System.nanoTime() - start;
        return new TimedResult<>(results, elapsed);
    }

    /**
     * Filters, sorts, and paginates attendance records according to validated {@link QueryCriteria}.
     */
    public TimedResult<PageResult<AttendanceRecord>> filterAndSort(QueryCriteria criteria) {
        Objects.requireNonNull(criteria, "criteria must not be null");

        String departmentFilter = normalizeOptionalDepartment(criteria.department());
        String sanitizedQuery = InputValidator.validateOptionalQuery(criteria.searchQuery(), config.maxQueryLength());
        String queryLower = sanitizedQuery.toLowerCase(Locale.ROOT);
        Double minPct = criteria.minAttendance() == null
                ? null
                : InputValidator.requirePercentage(criteria.minAttendance(), "minAttendance");
        SortOrder sortOrder = criteria.sortOrder() == null ? SortOrder.ATTENDANCE_DESC : criteria.sortOrder();
        int clampedPageSize = InputValidator.clampPageSize(
                criteria.pageSize(),
                config.defaultPageSize(),
                config.maxPageSize()
        );

        long start = System.nanoTime();

        boolean isUnfiltered = departmentFilter.isEmpty()
                && queryLower.isEmpty()
                && minPct == null
                && !criteria.belowThresholdOnly();

        List<AttendanceRecord> working;
        if (isUnfiltered && sortOrder == SortOrder.ATTENDANCE_DESC) {
            working = repository.findAllSorted();
        } else {
            List<AttendanceRecord> candidates = departmentFilter.isEmpty()
                    ? repository.findAll()
                    : repository.findByDepartment(departmentFilter);

            List<AttendanceRecord> filtered = new ArrayList<>();
            double threshold = config.minAttendanceThreshold();
            for (AttendanceRecord record : candidates) {
                if (criteria.belowThresholdOnly() && record.attendancePercent() >= threshold) {
                    continue;
                }
                if (minPct != null && record.attendancePercent() < minPct) {
                    continue;
                }
                if (!queryLower.isEmpty()) {
                    boolean idHit = record.studentId().toLowerCase(Locale.ROOT).contains(queryLower);
                    boolean nameHit = record.studentName().toLowerCase(Locale.ROOT).contains(queryLower);
                    if (!idHit && !nameHit) {
                        continue;
                    }
                }
                filtered.add(record);
            }
            filtered.sort(sortOrder.comparator());
            working = filtered;
        }

        PageResult<AttendanceRecord> page = paginate(working, criteria.page(), clampedPageSize);
        long elapsed = System.nanoTime() - start;
        return new TimedResult<>(page, elapsed);
    }

    /**
     * Produces an unmodifiable {@link TreeMap}-sorted summary of attendance statistics per department.
     */
    public TimedResult<Map<String, DepartmentSummary>> summarizeByDepartment() {
        long start = System.nanoTime();
        Map<String, DepartmentSummary> summaries = new TreeMap<>();
        double threshold = config.minAttendanceThreshold();

        for (String dept : repository.getDepartments()) {
            List<AttendanceRecord> records = repository.findByDepartment(dept);
            if (records.isEmpty()) {
                continue;
            }
            double sum = 0.0;
            double min = Double.MAX_VALUE;
            double max = Double.MIN_VALUE;
            int below = 0;

            for (AttendanceRecord record : records) {
                double pct = record.attendancePercent();
                sum += pct;
                if (pct < min) {
                    min = pct;
                }
                if (pct > max) {
                    max = pct;
                }
                if (pct < threshold) {
                    below++;
                }
            }

            double avg = Math.round((sum / records.size()) * 100.0) / 100.0;
            summaries.put(dept, new DepartmentSummary(dept, records.size(), avg, min, max, below));
        }

        long elapsed = System.nanoTime() - start;
        return new TimedResult<>(Collections.unmodifiableMap(summaries), elapsed);
    }

    /**
     * Slices a list into an immutable {@link PageResult} while clamping page and pageSize into safe bounds.
     */
    public <T> PageResult<T> paginate(List<T> source, int requestedPage, int requestedPageSize) {
        Objects.requireNonNull(source, "source list must not be null");
        int pageSize = InputValidator.clampPageSize(
                requestedPageSize,
                config.defaultPageSize(),
                config.maxPageSize()
        );
        int totalItems = source.size();
        int totalPages = totalItems == 0 ? 1 : (int) Math.ceil((double) totalItems / pageSize);
        int page = InputValidator.clampPage(requestedPage, totalPages);

        if (totalItems == 0) {
            return new PageResult<>(Collections.emptyList(), 1, pageSize, 0, 1);
        }

        int fromIndex = (page - 1) * pageSize;
        int toIndex = Math.min(fromIndex + pageSize, totalItems);
        return new PageResult<>(source.subList(fromIndex, toIndex), page, pageSize, totalItems, totalPages);
    }

    public Set<String> getSortedDepartments() {
        return repository.getDepartments();
    }

    public AttendanceConfig getConfig() {
        return config;
    }

    public AttendanceRepository getRepository() {
        return repository;
    }

    private String normalizeOptionalDepartment(String rawDepartment) {
        if (rawDepartment == null) {
            return "";
        }
        String sanitized = InputValidator.stripControlCharacters(rawDepartment);
        if (sanitized.isEmpty() || "ALL".equalsIgnoreCase(sanitized)) {
            return "";
        }
        return InputValidator.requireValidKey(sanitized, config.maxKeyLength(), "department");
    }
}
