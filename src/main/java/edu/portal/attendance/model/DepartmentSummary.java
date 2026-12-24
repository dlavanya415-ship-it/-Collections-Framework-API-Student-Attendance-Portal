package edu.portal.attendance.model;

/**
 * Immutable aggregate attendance metrics for a single academic department.
 */
public record DepartmentSummary(
        String department,
        int studentCount,
        double averageAttendance,
        double minAttendance,
        double maxAttendance,
        int belowThresholdCount
) {
}
