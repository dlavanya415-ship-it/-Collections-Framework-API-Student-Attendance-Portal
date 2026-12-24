package edu.portal.attendance.exception;

/**
 * Base runtime exception for domain errors inside the Student Attendance Portal.
 */
public class AttendanceException extends RuntimeException {
    private static final long serialVersionUID = 1L;

    public AttendanceException(String message) {
        super(message);
    }

    public AttendanceException(String message, Throwable cause) {
        super(message, cause);
    }
}
