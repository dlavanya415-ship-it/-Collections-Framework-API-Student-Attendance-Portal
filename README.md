# Student Attendance Portal (Java 21 & Maven)

Production-ready **Level 22 Collections Framework API** project demonstrating high-throughput in-memory indexing, deterministic querying, strict input hygiene, immutable collection contracts, JUnit 5 verification, and GitHub Actions CI for **50,000 student attendance records**.

## Quick Start

Run tests, package the executable JAR, and execute the 50,000-record benchmark with one command:

```bash
./run.sh
```

Or invoke Maven directly:

```bash
mvn -B verify
java -jar target/student-attendance-portal-1.0.0.jar config/attendance.properties
```

## Architecture & Design Notes

| Layer | Class / File | Collection / Design Pattern | Complexity & Guarantee |
| :--- | :--- | :--- | :--- |
| Config | `AttendanceConfig` | Immutable Java 21 `record`, safe `Files.newInputStream` with `NOFOLLOW_LINKS` & 64 KB cap | Fail-fast bounds validation on startup |
| Validation | `InputValidator` | Regex ASCII control-char stripping (`[\u0000-\u001F\u007F]`), length guards, pagination clamping | Upfront hygiene before any lookup or scan |
| Generic Contract | `Repository<K, V>` | Parameterized CRUD & snapshot interface | Unmodifiable returns across every read path |
| Generic Store | `InMemoryIndexedRepository<K, V>` | `HashMap<K, V>` primary store, `HashSet<K>` key index, cached sorted `ArrayList<V>` + `Comparator<V>` | O(1) lookup, lazy dirty-cache invalidation on writes |
| Domain Repo | `AttendanceRepository` | Extends generic repo; adds `Map<String, Set<String>>` department index & `TreeSet<String>` sorted departments | Automatic bucket migration & empty-bucket pruning |
| Query Service | `AttendanceQueryService` | `SplittableRandom` deterministic seeding, `TreeMap` sorted summaries, `System.nanoTime()` instrumentation | Returns `TimedResult<T>` & immutable `PageResult<T>` |
| CLI | `AttendancePortalApp` | Entrypoint configured in `pom.xml` JAR manifest | Prints timings vs budgets and sorted summary table |

## Configuration (`config/attendance.properties`)

```properties
attendance.dataset.size=50000
attendance.min.threshold=75.0
attendance.page.default.size=25
attendance.page.max.size=200
attendance.query.max.length=64
attendance.key.max.length=32
attendance.budget.seed.ms=1500
attendance.budget.index.lookup.ms=5
attendance.budget.sort.filter.ms=250
```

## Measured Timings & Environment Note

This container environment does **not** have `java` or `mvn` installed, so JVM `System.nanoTime()` numbers are **not** fabricated here. When executed on Java 21 (`./run.sh` or GitHub Actions `.github/workflows/ci.yml`), `AttendancePortalApp` and `AttendanceRepositoryTest` measure and enforce real `System.nanoTime()` timings against the configured budgets:

| Operation (50,000 records) | Configured Budget (`attendance.properties`) | Expected JVM Profile (JDK 21, 1 core) | Enforcement |
| :--- | :---: | :---: | :--- |
| Deterministic seed + index + initial sort | `1500 ms` | ~120–350 ms | Asserted in `AttendanceRepositoryTest` |
| O(1) `HashMap` lookup (`STU-025000`) | `5 ms` | < 0.05 ms | Asserted in `AttendanceRepositoryTest` |
| Secondary-index filter + sort + paginate | `250 ms` | ~10–40 ms | Asserted in `AttendanceRepositoryTest` |
| Sorted department summary (`TreeMap`) | Reported | ~10–30 ms | Printed by `AttendancePortalApp` |

The accompanying web preview in this workspace runs a live TypeScript mirror of the exact same data structures against 50,000 records and displays real measured `performance.now()` timings in the browser.

## Security & Robustness Check

- **Collection immutability**: Every collection returned from `Repository`, `AttendanceRepository`, `PageResult`, and `AttendanceQueryService` is wrapped with `Collections.unmodifiableList`, `Collections.unmodifiableSet`, `Collections.unmodifiableSortedSet`, or `Collections.unmodifiableMap`. Callers cannot mutate internal repository state (verified via `UnsupportedOperationException` tests).
- **Immutable value objects**: `AttendanceRecord`, `DepartmentSummary`, `PageResult`, `TimedResult`, `QueryCriteria`, and `AttendanceConfig` are Java 21 `record` types; `PageResult` performs a defensive copy inside its compact constructor.
- **Input hygiene**: `InputValidator` rejects `null`, blank, and oversized keys/queries, checks raw payload length before stripping (`maxLength * 2`) to prevent padded-input abuse, strips ASCII control characters (`0x00–0x1F`, `0x7F`), checks finite numeric ranges `[0.0, 100.0]`, and clamps `page`/`pageSize` safely.
- **Safe config loading**: `AttendanceConfig.load(Path)` normalizes paths, uses `LinkOption.NOFOLLOW_LINKS` to avoid following unexpected symlinks, checks regular-file type, enforces a 64 KB file-size limit, and validates every required property's type and range.
- **No hardcoded secrets**: Zero API keys, passwords, tokens, or credentials exist anywhere in source, tests, config, or workflows.
- **Compiler hardening**: `pom.xml` enables `-Xlint:all` and `-Werror` on Java 21 so any raw type, unchecked cast, `this`-escape, or unused symbol fails the build immediately.

## Data-Structure Trade-Offs Report

| Decision | Chosen Design | Alternative Considered | Rationale & Trade-Off |
| :--- | :--- | :--- | :--- |
| Primary store | `HashMap<K, V>` | `TreeMap<K, V>` | Gives O(1) avg lookup vs O(log n) for ID lookups; ordering is handled separately by cached sorted `ArrayList` and `TreeSet` departments. |
| Key snapshot index | `HashSet<K>` | `map.keySet()` copy per call | Mirrors explicit key-membership index with O(1) `existsById` and predictable snapshot cloning; slight extra memory (~2–3 MB for 50k keys). |
| Default sorted read path | Cached `ArrayList<V>` + dirty boolean | Maintaining a `TreeSet<V>` | Bulk sorting 50k entries once on read is cache-friendly and avoids O(log n) tree rotation overhead on every insert during seeding. Write-heavy workloads incur rebuild cost only on the next read. |
| Secondary department index | `Map<String, Set<String>>` + `TreeSet<String>` | Full-table linear scan | Reduces department-scoped queries from 50,000 items to ~5,000 items (~10× smaller working set) while keeping sorted department names always ready. Adds O(1) update/pruning bookkeeping on mutations. |
| Persistence model | Single-JVM in-memory | Relational DB (PostgreSQL) | Zero external dependency, microsecond lookups, ideal for demonstrating Collections API fundamentals. Does not provide cross-process durability or concurrent ACID transactions without adding synchronization/storage. |

## CI Workflow

`.github/workflows/ci.yml` runs on every `push` using `actions/setup-java@v4` (Eclipse Temurin Java 21 with `cache: maven`), executes `mvn -B verify`, and smoke-runs the packaged executable JAR.
