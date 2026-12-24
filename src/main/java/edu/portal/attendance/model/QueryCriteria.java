package edu.portal.attendance.model;

/**
 * Immutable query specification for filtering, sorting, and paginating attendance records.
 */
public record QueryCriteria(
        String department,
        String searchQuery,
        Double minAttendance,
        boolean belowThresholdOnly,
        SortOrder sortOrder,
        int page,
        int pageSize
) {
    public static QueryCriteria defaults(int defaultPageSize) {
        return new QueryCriteria(null, null, null, false, SortOrder.ATTENDANCE_DESC, 1, defaultPageSize);
    }
}
