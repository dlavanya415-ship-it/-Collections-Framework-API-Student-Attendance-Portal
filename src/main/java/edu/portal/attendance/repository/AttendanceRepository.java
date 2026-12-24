package edu.portal.attendance.repository;

import edu.portal.attendance.exception.ValidationException;
import edu.portal.attendance.model.AttendanceRecord;
import edu.portal.attendance.model.SortOrder;
import edu.portal.attendance.validation.InputValidator;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;

/**
 * Specialized repository for {@link AttendanceRecord} entities maintaining secondary indexes:
 * <ul>
 *     <li>{@code Map<String, Set<String>> departmentIndex} mapping department name to student IDs</li>
 *     <li>{@code TreeSet<String> sortedDepartments} keeping active departments in sorted order</li>
 * </ul>
 */
public class AttendanceRepository extends InMemoryIndexedRepository<String, AttendanceRecord> {
    private final int maxKeyLength;
    private final Map<String, Set<String>> departmentIndex;
    private final TreeSet<String> sortedDepartments;

    public AttendanceRepository() {
        this(AttendanceRecord.DEFAULT_MAX_KEY_LENGTH, 16);
    }

    public AttendanceRepository(int maxKeyLength, int initialCapacity) {
        super(SortOrder.ATTENDANCE_DESC.comparator(), initialCapacity);
        if (maxKeyLength < 1) {
            throw new ValidationException("maxKeyLength must be at least 1");
        }
        this.maxKeyLength = maxKeyLength;
        this.departmentIndex = new HashMap<>();
        this.sortedDepartments = new TreeSet<>();
    }

    public AttendanceRecord insertRecord(AttendanceRecord record) {
        validateValue(record);
        return insert(record.studentId(), record);
    }

    public AttendanceRecord saveRecord(AttendanceRecord record) {
        validateValue(record);
        return save(record.studentId(), record);
    }

    @Override
    protected String validateKey(String key) {
        return InputValidator.requireValidKey(key, maxKeyLength, "studentId");
    }

    @Override
    protected AttendanceRecord validateValue(AttendanceRecord value) {
        AttendanceRecord checked = super.validateValue(value);
        InputValidator.requireValidKey(checked.studentId(), maxKeyLength, "studentId");
        return checked;
    }

    @Override
    public AttendanceRecord insert(String key, AttendanceRecord value) {
        String validKey = validateKey(key);
        AttendanceRecord validValue = validateValue(value);
        if (!validKey.equals(validValue.studentId())) {
            throw new ValidationException("Key '" + validKey + "' must match record studentId '" + validValue.studentId() + "'");
        }
        return super.insert(validKey, validValue);
    }

    @Override
    public AttendanceRecord save(String key, AttendanceRecord value) {
        String validKey = validateKey(key);
        AttendanceRecord validValue = validateValue(value);
        if (!validKey.equals(validValue.studentId())) {
            throw new ValidationException("Key '" + validKey + "' must match record studentId '" + validValue.studentId() + "'");
        }
        return super.save(validKey, validValue);
    }

    @Override
    protected void onAfterSave(String key, AttendanceRecord previousValue, AttendanceRecord newValue) {
        if (previousValue != null && !previousValue.department().equals(newValue.department())) {
            removeFromDepartmentIndex(previousValue.department(), key);
        }
        Set<String> ids = departmentIndex.computeIfAbsent(newValue.department(), ignored -> new HashSet<>());
        ids.add(key);
        sortedDepartments.add(newValue.department());
    }

    @Override
    protected void onAfterDelete(String key, AttendanceRecord removedValue) {
        removeFromDepartmentIndex(removedValue.department(), key);
    }

    @Override
    protected void onAfterClear() {
        departmentIndex.clear();
        sortedDepartments.clear();
    }

    /**
     * Returns an unmodifiable sorted view of all departments that currently have at least one record.
     */
    public Set<String> getDepartments() {
        TreeSet<String> snapshot = new TreeSet<>();
        snapshot.addAll(sortedDepartments);
        return Collections.unmodifiableSortedSet(snapshot);
    }

    /**
     * Returns an unmodifiable snapshot of student IDs belonging to the given department.
     */
    public Set<String> findIdsByDepartment(String rawDepartment) {
        String dept = InputValidator.requireValidKey(rawDepartment, maxKeyLength, "department");
        Set<String> ids = departmentIndex.get(dept);
        if (ids == null || ids.isEmpty()) {
            return Collections.emptySet();
        }
        return Collections.unmodifiableSet(new HashSet<>(ids));
    }

    /**
     * Resolves all {@link AttendanceRecord} entries for a department via its secondary index.
     */
    public List<AttendanceRecord> findByDepartment(String rawDepartment) {
        Set<String> ids = findIdsByDepartment(rawDepartment);
        if (ids.isEmpty()) {
            return Collections.emptyList();
        }
        List<AttendanceRecord> results = new ArrayList<>(ids.size());
        for (String id : ids) {
            Optional<AttendanceRecord> match = findById(id);
            match.ifPresent(results::add);
        }
        return Collections.unmodifiableList(results);
    }

    /**
     * Verifies internal consistency between primary store, key index, department index, and sorted departments.
     */
    public int getIndexedDepartmentMemberCount() {
        int total = 0;
        for (Set<String> bucket : departmentIndex.values()) {
            total += bucket.size();
        }
        return total;
    }

    private void removeFromDepartmentIndex(String department, String studentId) {
        Set<String> bucket = departmentIndex.get(department);
        if (bucket == null) {
            return;
        }
        bucket.remove(studentId);
        if (bucket.isEmpty()) {
            departmentIndex.remove(department);
            sortedDepartments.remove(department);
        }
    }
}
