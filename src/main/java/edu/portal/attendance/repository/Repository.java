package edu.portal.attendance.repository;

import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Generic key-value repository contract returning immutable collection snapshots.
 *
 * @param <K> unique key type
 * @param <V> stored entity type
 */
public interface Repository<K, V> {

    /**
     * Inserts a new entry and fails if the key already exists.
     */
    V insert(K key, V value);

    /**
     * Inserts a new entry or replaces the existing entry for {@code key}.
     */
    V save(K key, V value);

    Optional<V> findById(K key);

    boolean existsById(K key);

    Optional<V> deleteById(K key);

    /**
     * Returns an unmodifiable snapshot of all stored values.
     */
    List<V> findAll();

    /**
     * Returns an unmodifiable snapshot of all stored keys.
     */
    Set<K> findAllKeys();

    /**
     * Returns an unmodifiable sorted view of all stored values using the repository comparator.
     */
    List<V> findAllSorted();

    int size();

    boolean isEmpty();

    void clear();
}
