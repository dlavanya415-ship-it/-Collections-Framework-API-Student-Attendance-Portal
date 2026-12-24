package edu.portal.attendance.exception;

/**
 * Raised when caller input or configuration values fail upfront validation rules.
 */
public class ValidationException extends AttendanceException {
    private static final long serialVersionUID = 1L;

    public ValidationException(String message) {
        super(message);
    }

    public ValidationException(String message, Throwable cause) {
        super(message, cause);
    }
}
