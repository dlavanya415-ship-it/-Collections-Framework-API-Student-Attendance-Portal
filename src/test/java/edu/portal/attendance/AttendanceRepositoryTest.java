package edu.portal.attendance;

import edu.portal.attendance.config.AttendanceConfig;
import edu.portal.attendance.exception.DuplicateKeyException;
import edu.portal.attendance.exception.ValidationException;
import edu.portal.attendance.model.AttendanceRecord;
import edu.portal.attendance.model.DepartmentSummary;
import edu.portal.attendance.model.PageResult;
import edu.portal.attendance.model.QueryCriteria;
import edu.portal.attendance.model.SortOrder;
import edu.portal.attendance.model.TimedResult;
import edu.portal.attendance.repository.AttendanceRepository;
import edu.portal.attendance.service.AttendanceQueryService;
import edu.portal.attendance.validation.InputValidator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AttendanceRepositoryTest {
    private AttendanceConfig config;
    private AttendanceRepository repository;
    private AttendanceQueryService service;

    @BeforeEach
    void setUp() {
        config = AttendanceConfig.loadDefault();
        repository = new AttendanceRepository(config.maxKeyLength(), 64);
        service = new AttendanceQueryService(config, repository);
    }

    @Test
    @DisplayName("Rejects null, blank, control-only, and oversized keys and values")
    void rejectsInvalidKeysAndValues() {
        AttendanceRecord valid = AttendanceRecord.of("STU-000001", "Aarav Sharma", "Physics", 80, 100);
        String oversizedKey = "K".repeat(config.maxKeyLength() + 1);

        assertThrows(ValidationException.class, () -> repository.insert(null, valid));
        assertThrows(ValidationException.class, () -> repository.insert("   ", valid));
        assertThrows(ValidationException.class, () -> repository.insert("\u0000\u0007\n\t", valid));
        assertThrows(ValidationException.class, () -> repository.insert(oversizedKey, valid));
        assertThrows(ValidationException.class, () -> repository.insert("STU-000001", null));
        assertThrows(ValidationException.class, () -> repository.findById(null));
        assertThrows(ValidationException.class, () -> repository.findById("  \r\n "));
        assertThrows(ValidationException.class, () -> repository.findById(oversizedKey));
        assertThrows(ValidationException.class, () -> repository.insert("STU-999999", valid));
    }

    @Test
    @DisplayName("Rejects duplicate keys on insert and updates cleanly on save")
    void handlesDuplicateKeysAndUpdates() {
        AttendanceRecord first = AttendanceRecord.of("STU-000100", "Maya Kim", "Physics", 85, 100);
        AttendanceRecord duplicate = AttendanceRecord.of("STU-000100", "Maya Kim", "Biology", 92, 100);

        repository.insertRecord(first);
        assertThrows(DuplicateKeyException.class, () -> repository.insertRecord(duplicate));
        assertEquals(1, repository.size());
        assertEquals("Physics", repository.findById("STU-000100").orElseThrow().department());

        repository.saveRecord(duplicate);
        assertEquals(1, repository.size());
        assertEquals("Biology", repository.findById("STU-000100").orElseThrow().department());
        assertEquals(Set.of("Biology"), repository.getDepartments());
        assertTrue(repository.findIdsByDepartment("Physics").isEmpty());
        assertEquals(Set.of("STU-000100"), repository.findIdsByDepartment("Biology"));
        assertEquals(1, repository.getIndexedDepartmentMemberCount());
    }

    @Test
    @DisplayName("Empty repository returns safe empty snapshots and page metadata")
    void handlesEmptyRepositoryGracefully() {
        assertTrue(repository.isEmpty());
        assertEquals(0, repository.size());
        assertTrue(repository.findById("STU-000001").isEmpty());
        assertFalse(repository.existsById("STU-000001"));
        assertTrue(repository.deleteById("STU-000001").isEmpty());
        assertTrue(repository.findAll().isEmpty());
        assertTrue(repository.findAllKeys().isEmpty());
        assertTrue(repository.findAllSorted().isEmpty());
        assertTrue(repository.getDepartments().isEmpty());
        assertTrue(repository.findByDepartment("Physics").isEmpty());

        Map<String, DepartmentSummary> summary = service.summarizeByDepartment().value();
        assertTrue(summary.isEmpty());

        PageResult<AttendanceRecord> page = service.filterAndSort(QueryCriteria.defaults(config.defaultPageSize())).value();
        assertEquals(0, page.totalItems());
        assertEquals(1, page.page());
        assertEquals(1, page.totalPages());
        assertTrue(page.items().isEmpty());
    }

    @Test
    @DisplayName("Maintains secondary index and sorted TreeSet departments across mutations")
    void maintainsSecondaryIndexConsistency() {
        repository.saveRecord(AttendanceRecord.of("STU-01", "Noah Carter", "Mathematics", 90, 100));
        repository.saveRecord(AttendanceRecord.of("STU-02", "Zoe Bennett", "Aerospace", 70, 100));
        repository.saveRecord(AttendanceRecord.of("STU-03", "Rohan Verma", "ComputerScience", 88, 100));
        repository.saveRecord(AttendanceRecord.of("STU-04", "Hana Sato", "Aerospace", 95, 100));

        assertEquals(List.of("Aerospace", "ComputerScience", "Mathematics"), List.copyOf(repository.getDepartments()));
        assertEquals(4, repository.getIndexedDepartmentMemberCount());
        assertEquals(2, repository.findIdsByDepartment("Aerospace").size());

        // Move STU-02 out of Aerospace; Aerospace must remain because STU-04 is still in it.
        repository.saveRecord(AttendanceRecord.of("STU-02", "Zoe Bennett", "Mathematics", 76, 100));
        assertEquals(Set.of("STU-04"), repository.findIdsByDepartment("Aerospace"));
        assertEquals(Set.of("STU-01", "STU-02"), repository.findIdsByDepartment("Mathematics"));

        // Delete last member of Aerospace; empty department bucket must be pruned from TreeSet.
        repository.deleteById("STU-04");
        assertFalse(repository.getDepartments().contains("Aerospace"));
        assertTrue(repository.findIdsByDepartment("Aerospace").isEmpty());
        assertEquals(3, repository.getIndexedDepartmentMemberCount());

        repository.clear();
        assertTrue(repository.isEmpty());
        assertTrue(repository.getDepartments().isEmpty());
        assertEquals(0, repository.getIndexedDepartmentMemberCount());
    }

    @Test
    @DisplayName("Invalidates cached sorted ArrayList only when repository mutates")
    void invalidatesSortedCacheOnMutation() {
        repository.saveRecord(AttendanceRecord.of("STU-01", "A", "Physics", 60, 100));
        repository.saveRecord(AttendanceRecord.of("STU-02", "B", "Physics", 95, 100));

        assertTrue(repository.isSortedCacheDirty());
        List<AttendanceRecord> firstRead = repository.findAllSorted();
        assertEquals(1, repository.getSortedCacheRebuildCount());
        assertFalse(repository.isSortedCacheDirty());
        assertEquals("STU-02", firstRead.getFirst().studentId());

        // Repeated read must reuse cached list without rebuilding.
        repository.findAllSorted();
        assertEquals(1, repository.getSortedCacheRebuildCount());

        // Mutation invalidates cache; next read triggers exactly one rebuild.
        repository.saveRecord(AttendanceRecord.of("STU-03", "C", "Physics", 99, 100));
        assertTrue(repository.isSortedCacheDirty());
        List<AttendanceRecord> afterSave = repository.findAllSorted();
        assertEquals(2, repository.getSortedCacheRebuildCount());
        assertEquals("STU-03", afterSave.getFirst().studentId());
    }

    @Test
    @DisplayName("Enforces unmodifiable collections on every repository and service return")
    void enforcesUnmodifiableReturns() {
        AttendanceRecord sample = AttendanceRecord.of("STU-01", "Claire Diaz", "Physics", 90, 100);
        repository.saveRecord(sample);

        List<AttendanceRecord> all = repository.findAll();
        Set<String> keys = repository.findAllKeys();
        List<AttendanceRecord> sorted = repository.findAllSorted();
        Set<String> departments = repository.getDepartments();
        Set<String> deptIds = repository.findIdsByDepartment("Physics");
        List<AttendanceRecord> deptRecords = repository.findByDepartment("Physics");
        PageResult<AttendanceRecord> page = service.filterAndSort(QueryCriteria.defaults(10)).value();
        Map<String, DepartmentSummary> summary = service.summarizeByDepartment().value();

        assertThrows(UnsupportedOperationException.class, () -> all.add(sample));
        assertThrows(UnsupportedOperationException.class, () -> keys.add("STU-99"));
        assertThrows(UnsupportedOperationException.class, () -> sorted.clear());
        assertThrows(UnsupportedOperationException.class, () -> departments.add("History"));
        assertThrows(UnsupportedOperationException.class, () -> deptIds.remove("STU-01"));
        assertThrows(UnsupportedOperationException.class, () -> deptRecords.add(sample));
        assertThrows(UnsupportedOperationException.class, () -> page.items().add(sample));
        assertThrows(UnsupportedOperationException.class, () -> summary.clear());
    }

    @Test
    @DisplayName("Strips ASCII control characters, rejects oversized queries, and clamps pagination")
    void sanitizesQueriesAndClampsPagination() {
        String cleaned = InputValidator.stripControlCharacters("\u0000  STU-\u00070001\n\t\u007F ");
        assertEquals("STU-0001", cleaned);

        String oversized = "q".repeat(config.maxQueryLength() + 1);
        assertThrows(ValidationException.class, () -> service.filterAndSort(
                new QueryCriteria(null, oversized, null, false, SortOrder.NAME_ASC, 1, 25)
        ));

        String paddedPayload = "\u0000".repeat((config.maxQueryLength() * 2) + 5);
        assertThrows(ValidationException.class, () -> service.filterAndSort(
                new QueryCriteria(null, paddedPayload, null, false, SortOrder.NAME_ASC, 1, 25)
        ));

        for (int i = 1; i <= 15; i++) {
            repository.saveRecord(AttendanceRecord.of("STU-" + String.format("%03d", i), "Student " + i, "Civil", 80, 100));
        }

        PageResult<AttendanceRecord> clampedLow = service.filterAndSort(
                new QueryCriteria(null, "\u0001Student\u0000", null, false, SortOrder.STUDENT_ID_ASC, -5, 0)
        ).value();
        assertEquals(1, clampedLow.page());
        assertEquals(config.defaultPageSize(), clampedLow.pageSize());
        assertEquals(15, clampedLow.totalItems());

        PageResult<AttendanceRecord> clampedHigh = service.filterAndSort(
                new QueryCriteria(null, null, null, false, SortOrder.STUDENT_ID_ASC, 999, 50_000)
        ).value();
        assertEquals(config.maxPageSize(), clampedHigh.pageSize());
        assertEquals(1, clampedHigh.page());
        assertEquals(15, clampedHigh.items().size());
    }

    @Test
    @DisplayName("Rejects missing or out-of-bounds configuration files safely")
    void validatesConfigurationLoading(@TempDir Path tempDir) throws IOException {
        Path missing = tempDir.resolve("does-not-exist.properties");
        assertThrows(ValidationException.class, () -> AttendanceConfig.load(missing));

        Properties invalid = new Properties();
        invalid.setProperty("attendance.dataset.size", "50000");
        invalid.setProperty("attendance.min.threshold", "120.0");
        invalid.setProperty("attendance.page.default.size", "25");
        invalid.setProperty("attendance.page.max.size", "200");
        invalid.setProperty("attendance.query.max.length", "64");
        invalid.setProperty("attendance.key.max.length", "32");
        invalid.setProperty("attendance.budget.seed.ms", "1500");
        invalid.setProperty("attendance.budget.index.lookup.ms", "5");
        invalid.setProperty("attendance.budget.sort.filter.ms", "250");
        assertThrows(ValidationException.class, () -> AttendanceConfig.fromProperties(invalid));

        Path badPageRange = tempDir.resolve("bad.properties");
        Files.writeString(badPageRange, """
                attendance.dataset.size=100
                attendance.min.threshold=75.0
                attendance.page.default.size=500
                attendance.page.max.size=200
                attendance.query.max.length=64
                attendance.key.max.length=32
                attendance.budget.seed.ms=1000
                attendance.budget.index.lookup.ms=5
                attendance.budget.sort.filter.ms=200
                """);
        assertThrows(ValidationException.class, () -> AttendanceConfig.load(badPageRange));
    }

    @Test
    @DisplayName("Meets 50,000-record seed, O(1) lookup, and sort/filter timing budgets")
    void meetsFiftyThousandRecordTimingBudgets() {
        AttendanceRepository largeRepo = new AttendanceRepository(config.maxKeyLength(), config.datasetSize());
        AttendanceQueryService largeService = new AttendanceQueryService(config, largeRepo);

        TimedResult<Integer> seedResult = largeService.seedConfiguredDataset();
        assertEquals(config.datasetSize(), seedResult.value());
        assertEquals(config.datasetSize(), largeRepo.getIndexedDepartmentMemberCount());
        assertTrue(
                seedResult.isWithinBudgetMs(config.seedBudgetMs()),
                () -> "Seed exceeded budget: " + seedResult.elapsedMillis() + " ms > " + config.seedBudgetMs() + " ms"
        );

        // Warm up JVM path minimally, then measure O(1) lookup.
        largeService.lookupById("STU-000001");
        TimedResult<Optional<AttendanceRecord>> lookupResult = largeService.lookupById("STU-025000");
        assertTrue(lookupResult.value().isPresent());
        assertTrue(
                lookupResult.isWithinBudgetMs(config.indexLookupBudgetMs()),
                () -> "Index lookup exceeded budget: " + lookupResult.elapsedMillis() + " ms > " + config.indexLookupBudgetMs() + " ms"
        );

        TimedResult<PageResult<AttendanceRecord>> sortFilterResult = largeService.filterAndSort(
                new QueryCriteria("ComputerScience", "a", null, true, SortOrder.ATTENDANCE_ASC, 1, 50)
        );
        assertTrue(sortFilterResult.value().totalItems() > 0);
        assertTrue(sortFilterResult.value().items().size() <= 50);
        assertTrue(
                sortFilterResult.isWithinBudgetMs(config.sortFilterBudgetMs()),
                () -> "Sort/filter exceeded budget: " + sortFilterResult.elapsedMillis() + " ms > " + config.sortFilterBudgetMs() + " ms"
        );
    }
}
