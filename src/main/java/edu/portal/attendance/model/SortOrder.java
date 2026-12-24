package edu.portal.attendance.model;

import java.util.Comparator;

/**
 * Supported sort orders with deterministic tie-breakers on {@code studentId}.
 */
public enum SortOrder {
    ATTENDANCE_DESC(Comparator.comparingDouble(AttendanceRecord::attendancePercent)
            .reversed()
            .thenComparing(AttendanceRecord::studentId)),
    ATTENDANCE_ASC(Comparator.comparingDouble(AttendanceRecord::attendancePercent)
            .thenComparing(AttendanceRecord::studentId)),
    NAME_ASC(Comparator.comparing(AttendanceRecord::studentName, String.CASE_INSENSITIVE_ORDER)
            .thenComparing(AttendanceRecord::studentId)),
    STUDENT_ID_ASC(Comparator.comparing(AttendanceRecord::studentId));

    private final Comparator<AttendanceRecord> comparator;

    SortOrder(Comparator<AttendanceRecord> comparator) {
        this.comparator = comparator;
    }

    public Comparator<AttendanceRecord> comparator() {
        return comparator;
    }
}
