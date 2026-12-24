package edu.portal.attendance.exception;

/**
 * Raised when inserting a key that already exists in a repository via {@code insert}.
 */
public class DuplicateKeyException extends AttendanceException {
    private static final long serialVersionUID = 1L;

    public DuplicateKeyException(String message) {
        super(message);
    }
}
