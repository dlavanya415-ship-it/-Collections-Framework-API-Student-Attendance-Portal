package edu.portal.attendance.model;

import edu.portal.attendance.exception.ValidationException;
import edu.portal.attendance.validation.InputValidator;

/**
 * Immutable attendance record value object representing one student's cumulative attendance.
 */
public record AttendanceRecord(
        String studentId,
        String studentName,
        String department,
        int classesAttended,
        int totalClasses,
        double attendancePercent
) {
    public static final int DEFAULT_MAX_KEY_LENGTH = 32;
    public static final int MAX_NAME_LENGTH = 80;

    public AttendanceRecord {
        studentId = InputValidator.requireValidKey(studentId, DEFAULT_MAX_KEY_LENGTH, "studentId");
        studentName = InputValidator.requireValidKey(studentName, MAX_NAME_LENGTH, "studentName");
        department = InputValidator.requireValidKey(department, DEFAULT_MAX_KEY_LENGTH, "department");
        if (totalClasses < 1) {
            throw new ValidationException("totalClasses must be at least 1");
        }
        if (classesAttended < 0 || classesAttended > totalClasses) {
            throw new ValidationException("classesAttended must be between 0 and totalClasses");
        }
        attendancePercent = InputValidator.requirePercentage(attendancePercent, "attendancePercent");
    }

    public static AttendanceRecord of(
            String studentId,
            String studentName,
            String department,
            int classesAttended,
            int totalClasses
    ) {
        if (totalClasses < 1) {
            throw new ValidationException("totalClasses must be at least 1");
        }
        double pct = Math.round(((classesAttended * 100.0) / totalClasses) * 100.0) / 100.0;
        return new AttendanceRecord(studentId, studentName, department, classesAttended, totalClasses, pct);
    }
}
