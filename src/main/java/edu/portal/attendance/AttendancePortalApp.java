package edu.portal.attendance;

import edu.portal.attendance.config.AttendanceConfig;
import edu.portal.attendance.exception.AttendanceException;
import edu.portal.attendance.model.AttendanceRecord;
import edu.portal.attendance.model.DepartmentSummary;
import edu.portal.attendance.model.PageResult;
import edu.portal.attendance.model.QueryCriteria;
import edu.portal.attendance.model.SortOrder;
import edu.portal.attendance.model.TimedResult;
import edu.portal.attendance.repository.AttendanceRepository;
import edu.portal.attendance.service.AttendanceQueryService;

import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Command-line runner demonstrating config loading, 50,000-record seeding,
 * O(1) lookup, secondary-index filtering, department summarization, and timing budgets.
 */
public final class AttendancePortalApp {
    private AttendancePortalApp() {
    }

    public static void main(String[] args) {
        try {
            Path configPath = args.length > 0 ? Path.of(args[0]) : AttendanceConfig.DEFAULT_CONFIG_PATH;
            AttendanceConfig config = AttendanceConfig.load(configPath);

            AttendanceRepository repository = new AttendanceRepository(
                    config.maxKeyLength(),
                    config.datasetSize()
            );
            AttendanceQueryService service = new AttendanceQueryService(config, repository);

            TimedResult<Integer> seedResult = service.seedConfiguredDataset();
            TimedResult<Optional<AttendanceRecord>> lookupResult = service.lookupById("STU-025000");
            TimedResult<PageResult<AttendanceRecord>> filterResult = service.filterAndSort(
                    new QueryCriteria(
                            "ComputerScience",
                            "a",
                            null,
                            true,
                            SortOrder.ATTENDANCE_ASC,
                            1,
                            10
                    )
            );
            TimedResult<Map<String, DepartmentSummary>> summaryResult = service.summarizeByDepartment();

            System.out.println("=== Student Attendance Portal (Java 21 Collections API) ===");
            System.out.printf(Locale.ROOT, "Config path           : %s%n", configPath.toAbsolutePath().normalize());
            System.out.printf(Locale.ROOT, "Seeded records        : %,d (%.2f ms / budget %d ms)%n",
                    seedResult.value(), seedResult.elapsedMillis(), config.seedBudgetMs());
            System.out.printf(Locale.ROOT, "O(1) lookup STU-025000: %s (%.4f ms / budget %d ms)%n",
                    lookupResult.value().map(AttendanceRecord::studentName).orElse("NOT_FOUND"),
                    lookupResult.elapsedMillis(),
                    config.indexLookupBudgetMs());
            System.out.printf(Locale.ROOT, "Filter + sort query   : %,d matches (%.2f ms / budget %d ms)%n",
                    filterResult.value().totalItems(),
                    filterResult.elapsedMillis(),
                    config.sortFilterBudgetMs());
            System.out.printf(Locale.ROOT, "Department summaries  : %d departments (%.2f ms)%n",
                    summaryResult.value().size(),
                    summaryResult.elapsedMillis());

            System.out.println("\n--- Sorted Department Summary (Threshold < " + config.minAttendanceThreshold() + "%) ---");
            for (DepartmentSummary summary : summaryResult.value().values()) {
                System.out.printf(Locale.ROOT, "%-16s | count=%5d | avg=%6.2f%% | min=%6.2f%% | max=%6.2f%% | below=%4d%n",
                        summary.department(),
                        summary.studentCount(),
                        summary.averageAttendance(),
                        summary.minAttendance(),
                        summary.maxAttendance(),
                        summary.belowThresholdCount());
            }

            System.out.println("\n--- Sample Page 1 (ComputerScience, below threshold, lowest first) ---");
            for (AttendanceRecord record : filterResult.value().items()) {
                System.out.printf(Locale.ROOT, "%s | %-18s | %3d/%-3d | %6.2f%%%n",
                        record.studentId(),
                        record.studentName(),
                        record.classesAttended(),
                        record.totalClasses(),
                        record.attendancePercent());
            }
        } catch (AttendanceException ex) {
            System.err.println("Portal error: " + ex.getMessage());
            System.exit(1);
        }
    }
}
