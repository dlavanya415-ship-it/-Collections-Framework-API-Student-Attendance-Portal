package edu.portal.attendance.repository;

import edu.portal.attendance.exception.DuplicateKeyException;
import edu.portal.attendance.exception.ValidationException;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * Generic in-memory repository backed by:
 * <ul>
 *     <li>{@link HashMap} for O(1) average primary key lookups</li>
 *     <li>{@link HashSet} for O(1) key membership index snapshots</li>
 *     <li>{@link ArrayList} cached in sorted order via {@link Comparator} with dirty-flag invalidation</li>
 * </ul>
 * All read methods return unmodifiable collections to preserve internal encapsulation.
 */
public class InMemoryIndexedRepository<K, V> implements Repository<K, V> {
    private final Map<K, V> store;
    private final Set<K> keyIndex;
    private final Comparator<V> defaultComparator;

    private List<V> sortedCache;
    private boolean sortedCacheDirty;
    private int sortedCacheRebuildCount;

    public InMemoryIndexedRepository(Comparator<V> defaultComparator) {
        this(defaultComparator, 16);
    }

    public InMemoryIndexedRepository(Comparator<V> defaultComparator, int initialCapacity) {
        this.defaultComparator = Objects.requireNonNull(defaultComparator, "defaultComparator must not be null");
        if (initialCapacity < 1) {
            throw new ValidationException("initialCapacity must be at least 1");
        }
        int mapCapacity = (int) Math.ceil(initialCapacity / 0.75) + 1;
        this.store = new HashMap<>(mapCapacity);
        this.keyIndex = new HashSet<>(mapCapacity);
        this.sortedCache = Collections.emptyList();
        this.sortedCacheDirty = true;
        this.sortedCacheRebuildCount = 0;
    }

    @Override
    public V insert(K key, V value) {
        K validatedKey = validateKey(key);
        V validatedValue = validateValue(value);
        if (store.containsKey(validatedKey)) {
            throw new DuplicateKeyException("Duplicate key detected: " + validatedKey);
        }
        store.put(validatedKey, validatedValue);
        keyIndex.add(validatedKey);
        markSortedCacheDirty();
        onAfterSave(validatedKey, null, validatedValue);
        return validatedValue;
    }

    @Override
    public V save(K key, V value) {
        K validatedKey = validateKey(key);
        V validatedValue = validateValue(value);
        V previous = store.put(validatedKey, validatedValue);
        keyIndex.add(validatedKey);
        markSortedCacheDirty();
        onAfterSave(validatedKey, previous, validatedValue);
        return validatedValue;
    }

    @Override
    public Optional<V> findById(K key) {
        K validatedKey = validateKey(key);
        return Optional.ofNullable(store.get(validatedKey));
    }

    @Override
    public boolean existsById(K key) {
        K validatedKey = validateKey(key);
        return keyIndex.contains(validatedKey);
    }

    @Override
    public Optional<V> deleteById(K key) {
        K validatedKey = validateKey(key);
        V removed = store.remove(validatedKey);
        if (removed != null) {
            keyIndex.remove(validatedKey);
            markSortedCacheDirty();
            onAfterDelete(validatedKey, removed);
            return Optional.of(removed);
        }
        return Optional.empty();
    }

    @Override
    public List<V> findAll() {
        return Collections.unmodifiableList(new ArrayList<>(store.values()));
    }

    @Override
    public Set<K> findAllKeys() {
        return Collections.unmodifiableSet(new HashSet<>(keyIndex));
    }

    @Override
    public List<V> findAllSorted() {
        if (sortedCacheDirty) {
            List<V> rebuilt = new ArrayList<>(store.values());
            rebuilt.sort(defaultComparator);
            sortedCache = Collections.unmodifiableList(rebuilt);
            sortedCacheDirty = false;
            sortedCacheRebuildCount++;
        }
        return sortedCache;
    }

    @Override
    public int size() {
        return store.size();
    }

    @Override
    public boolean isEmpty() {
        return store.isEmpty();
    }

    @Override
    public void clear() {
        store.clear();
        keyIndex.clear();
        sortedCache = Collections.emptyList();
        sortedCacheDirty = false;
        onAfterClear();
    }

    public boolean isSortedCacheDirty() {
        return sortedCacheDirty;
    }

    public int getSortedCacheRebuildCount() {
        return sortedCacheRebuildCount;
    }

    public Comparator<V> getDefaultComparator() {
        return defaultComparator;
    }

    protected K validateKey(K key) {
        if (key == null) {
            throw new ValidationException("Repository key must not be null");
        }
        return key;
    }

    protected V validateValue(V value) {
        if (value == null) {
            throw new ValidationException("Repository value must not be null");
        }
        return value;
    }

    protected void markSortedCacheDirty() {
        this.sortedCacheDirty = true;
    }

    /**
     * Hook invoked after an entry is inserted or replaced.
     */
    protected void onAfterSave(K key, V previousValue, V newValue) {
        // Default no-op for subclasses without secondary indexes.
    }

    /**
     * Hook invoked after an existing entry is removed.
     */
    protected void onAfterDelete(K key, V removedValue) {
        // Default no-op for subclasses without secondary indexes.
    }

    /**
     * Hook invoked after the repository is cleared.
     */
    protected void onAfterClear() {
        // Default no-op for subclasses without secondary indexes.
    }
}
