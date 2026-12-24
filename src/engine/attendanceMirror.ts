export interface AttendanceConfig {
  datasetSize: number;
  minAttendanceThreshold: number;
  defaultPageSize: number;
  maxPageSize: number;
  maxQueryLength: number;
  maxKeyLength: number;
  seedBudgetMs: number;
  indexLookupBudgetMs: number;
  sortFilterBudgetMs: number;
}

export const DEFAULT_CONFIG: AttendanceConfig = Object.freeze({
  datasetSize: 50_000,
  minAttendanceThreshold: 75.0,
  defaultPageSize: 25,
  maxPageSize: 200,
  maxQueryLength: 64,
  maxKeyLength: 32,
  seedBudgetMs: 1500,
  indexLookupBudgetMs: 5,
  sortFilterBudgetMs: 250,
});

export class AttendanceException extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AttendanceException";
  }
}

export class ValidationException extends AttendanceException {
  constructor(message: string) {
    super(message);
    this.name = "ValidationException";
  }
}

export class DuplicateKeyException extends AttendanceException {
  constructor(message: string) {
    super(message);
    this.name = "DuplicateKeyException";
  }
}

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/g;

export class InputValidator {
  static stripControlCharacters(raw: string | null | undefined): string {
    if (raw == null) return "";
    return raw.replace(CONTROL_CHARS_REGEX, "").trim();
  }

  static requireValidKey(rawKey: string | null | undefined, maxLength: number, fieldName: string): string {
    if (rawKey == null) {
      throw new ValidationException(`${fieldName} must not be null`);
    }
    const sanitized = InputValidator.stripControlCharacters(rawKey);
    if (sanitized.length === 0) {
      throw new ValidationException(`${fieldName} must not be blank`);
    }
    if (sanitized.length > maxLength) {
      throw new ValidationException(`${fieldName} exceeds max length of ${maxLength} characters`);
    }
    return sanitized;
  }

  static validateOptionalQuery(rawQuery: string | null | undefined, maxLength: number): string {
    if (rawQuery == null) return "";
    if (rawQuery.length > maxLength * 2) {
      throw new ValidationException(`Search query raw payload exceeds safe limit of ${maxLength * 2} characters`);
    }
    const sanitized = InputValidator.stripControlCharacters(rawQuery);
    if (sanitized.length > maxLength) {
      throw new ValidationException(`Search query exceeds max length of ${maxLength} characters`);
    }
    return sanitized;
  }

  static requirePercentage(value: number, fieldName: string): number {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new ValidationException(`${fieldName} must be a finite number between 0.0 and 100.0`);
    }
    return value;
  }

  static clampPageSize(requestedPageSize: number, defaultPageSize: number, maxPageSize: number): number {
    if (!Number.isFinite(requestedPageSize) || requestedPageSize <= 0) {
      return Math.min(Math.max(defaultPageSize, 1), maxPageSize);
    }
    return Math.min(Math.floor(requestedPageSize), maxPageSize);
  }

  static clampPage(requestedPage: number, totalPages: number): number {
    const safeTotal = Math.max(1, totalPages);
    if (!Number.isFinite(requestedPage) || requestedPage < 1) {
      return 1;
    }
    return Math.min(Math.floor(requestedPage), safeTotal);
  }
}

export interface AttendanceRecord {
  readonly studentId: string;
  readonly studentName: string;
  readonly department: string;
  readonly classesAttended: number;
  readonly totalClasses: number;
  readonly attendancePercent: number;
}

export interface DepartmentSummary {
  readonly department: string;
  readonly studentCount: number;
  readonly averageAttendance: number;
  readonly minAttendance: number;
  readonly maxAttendance: number;
  readonly belowThresholdCount: number;
}

export interface PageResult<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

export interface TimedResult<T> {
  readonly value: T;
  readonly elapsedMs: number;
}

export type SortOrder = "ATTENDANCE_DESC" | "ATTENDANCE_ASC" | "NAME_ASC" | "STUDENT_ID_ASC";

export interface QueryCriteria {
  department?: string | null;
  searchQuery?: string | null;
  minAttendance?: number | null;
  belowThresholdOnly?: boolean;
  sortOrder?: SortOrder;
  page?: number;
  pageSize?: number;
}

function compareByOrder(order: SortOrder): (a: AttendanceRecord, b: AttendanceRecord) => number {
  switch (order) {
    case "ATTENDANCE_DESC":
      return (a, b) =>
        b.attendancePercent - a.attendancePercent || a.studentId.localeCompare(b.studentId);
    case "ATTENDANCE_ASC":
      return (a, b) =>
        a.attendancePercent - b.attendancePercent || a.studentId.localeCompare(b.studentId);
    case "NAME_ASC":
      return (a, b) =>
        a.studentName.localeCompare(b.studentName, undefined, { sensitivity: "base" }) ||
        a.studentId.localeCompare(b.studentId);
    case "STUDENT_ID_ASC":
      return (a, b) => a.studentId.localeCompare(b.studentId);
  }
}

export class InMemoryIndexedRepository<K, V> {
  protected readonly store = new Map<K, V>();
  protected readonly keyIndex = new Set<K>();
  private readonly defaultComparator: (a: V, b: V) => number;
  private sortedCache: readonly V[] = Object.freeze([]);
  private sortedCacheDirty = true;
  private sortedCacheRebuildCount = 0;

  constructor(defaultComparator: (a: V, b: V) => number) {
    this.defaultComparator = defaultComparator;
  }

  insert(key: K, value: V): V {
    const k = this.validateKey(key);
    const v = this.validateValue(value);
    if (this.store.has(k)) {
      throw new DuplicateKeyException(`Duplicate key detected: ${String(k)}`);
    }
    this.store.set(k, v);
    this.keyIndex.add(k);
    this.sortedCacheDirty = true;
    this.onAfterSave(k, undefined, v);
    return v;
  }

  save(key: K, value: V): V {
    const k = this.validateKey(key);
    const v = this.validateValue(value);
    const previous = this.store.get(k);
    this.store.set(k, v);
    this.keyIndex.add(k);
    this.sortedCacheDirty = true;
    this.onAfterSave(k, previous, v);
    return v;
  }

  findById(key: K): V | undefined {
    const k = this.validateKey(key);
    return this.store.get(k);
  }

  existsById(key: K): boolean {
    const k = this.validateKey(key);
    return this.keyIndex.has(k);
  }

  deleteById(key: K): V | undefined {
    const k = this.validateKey(key);
    const removed = this.store.get(k);
    if (removed !== undefined) {
      this.store.delete(k);
      this.keyIndex.delete(k);
      this.sortedCacheDirty = true;
      this.onAfterDelete(k, removed);
    }
    return removed;
  }

  findAll(): readonly V[] {
    return Object.freeze(Array.from(this.store.values()));
  }

  findAllKeys(): ReadonlySet<K> {
    return createImmutableSet(new Set(this.keyIndex));
  }

  findAllSorted(): readonly V[] {
    if (this.sortedCacheDirty) {
      const rebuilt = Array.from(this.store.values());
      rebuilt.sort(this.defaultComparator);
      this.sortedCache = Object.freeze(rebuilt);
      this.sortedCacheDirty = false;
      this.sortedCacheRebuildCount += 1;
    }
    return this.sortedCache;
  }

  size(): number {
    return this.store.size;
  }

  isEmpty(): boolean {
    return this.store.size === 0;
  }

  clear(): void {
    this.store.clear();
    this.keyIndex.clear();
    this.sortedCache = Object.freeze([]);
    this.sortedCacheDirty = false;
    this.onAfterClear();
  }

  isSortedCacheDirty(): boolean {
    return this.sortedCacheDirty;
  }

  getSortedCacheRebuildCount(): number {
    return this.sortedCacheRebuildCount;
  }

  protected validateKey(key: K): K {
    if (key == null) {
      throw new ValidationException("Repository key must not be null");
    }
    return key;
  }

  protected validateValue(value: V): V {
    if (value == null) {
      throw new ValidationException("Repository value must not be null");
    }
    return value;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected onAfterSave(_key: K, _prev: V | undefined, _next: V): void {
    // Subclass hook.
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected onAfterDelete(_key: K, _removed: V): void {
    // Subclass hook.
  }

  protected onAfterClear(): void {
    // Subclass hook.
  }
}

function createImmutableSet<T>(source: Set<T>): ReadonlySet<T> {
  return Object.freeze({
    get size() {
      return source.size;
    },
    has: (value: T) => source.has(value),
    forEach: (cb: (value: T, value2: T, set: ReadonlySet<T>) => void, thisArg?: unknown) =>
      source.forEach((v) => cb.call(thisArg, v, v, source)),
    entries: () => source.entries(),
    keys: () => source.keys(),
    values: () => source.values(),
    [Symbol.iterator]: () => source[Symbol.iterator](),
    add: () => {
      throw new TypeError("UnsupportedOperationException: Set is unmodifiable");
    },
    delete: () => {
      throw new TypeError("UnsupportedOperationException: Set is unmodifiable");
    },
    clear: () => {
      throw new TypeError("UnsupportedOperationException: Set is unmodifiable");
    },
  } as unknown as ReadonlySet<T>);
}

export class AttendanceRepository extends InMemoryIndexedRepository<string, AttendanceRecord> {
  private readonly maxKeyLength: number;
  private readonly departmentIndex = new Map<string, Set<string>>();
  private sortedDepartments: string[] = [];

  constructor(maxKeyLength = DEFAULT_CONFIG.maxKeyLength) {
    super(compareByOrder("ATTENDANCE_DESC"));
    this.maxKeyLength = maxKeyLength;
  }

  protected override validateKey(key: string): string {
    return InputValidator.requireValidKey(key, this.maxKeyLength, "studentId");
  }

  override insert(key: string, value: AttendanceRecord): AttendanceRecord {
    const validKey = this.validateKey(key);
    const validValue = this.validateValue(value);
    if (validKey !== validValue.studentId) {
      throw new ValidationException(`Key '${validKey}' must match record studentId '${validValue.studentId}'`);
    }
    return super.insert(validKey, validValue);
  }

  override save(key: string, value: AttendanceRecord): AttendanceRecord {
    const validKey = this.validateKey(key);
    const validValue = this.validateValue(value);
    if (validKey !== validValue.studentId) {
      throw new ValidationException(`Key '${validKey}' must match record studentId '${validValue.studentId}'`);
    }
    return super.save(validKey, validValue);
  }

  protected override onAfterSave(
    key: string,
    prev: AttendanceRecord | undefined,
    next: AttendanceRecord
  ): void {
    if (prev && prev.department !== next.department) {
      this.removeFromDepartmentIndex(prev.department, key);
    }
    let bucket = this.departmentIndex.get(next.department);
    if (!bucket) {
      bucket = new Set<string>();
      this.departmentIndex.set(next.department, bucket);
      this.rebuildSortedDepartments();
    }
    bucket.add(key);
  }

  protected override onAfterDelete(key: string, removed: AttendanceRecord): void {
    this.removeFromDepartmentIndex(removed.department, key);
  }

  protected override onAfterClear(): void {
    this.departmentIndex.clear();
    this.sortedDepartments = [];
  }

  getDepartments(): readonly string[] {
    return Object.freeze([...this.sortedDepartments]);
  }

  findIdsByDepartment(rawDepartment: string): ReadonlySet<string> {
    const dept = InputValidator.requireValidKey(rawDepartment, this.maxKeyLength, "department");
    const bucket = this.departmentIndex.get(dept);
    return createImmutableSet(bucket ? new Set(bucket) : new Set<string>());
  }

  findByDepartment(rawDepartment: string): readonly AttendanceRecord[] {
    const dept = InputValidator.requireValidKey(rawDepartment, this.maxKeyLength, "department");
    const bucket = this.departmentIndex.get(dept);
    if (!bucket || bucket.size === 0) return Object.freeze([]);
    const list: AttendanceRecord[] = [];
    for (const id of bucket) {
      const rec = this.store.get(id);
      if (rec) list.push(rec);
    }
    return Object.freeze(list);
  }

  getIndexedDepartmentMemberCount(): number {
    let total = 0;
    for (const bucket of this.departmentIndex.values()) {
      total += bucket.size;
    }
    return total;
  }

  private removeFromDepartmentIndex(department: string, studentId: string): void {
    const bucket = this.departmentIndex.get(department);
    if (!bucket) return;
    bucket.delete(studentId);
    if (bucket.size === 0) {
      this.departmentIndex.delete(department);
      this.rebuildSortedDepartments();
    }
  }

  private rebuildSortedDepartments(): void {
    this.sortedDepartments = Array.from(this.departmentIndex.keys()).sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0
    );
  }
}

const DEPARTMENTS = [
  "Aerospace", "Biology", "Civil", "ComputerScience", "Economics",
  "Electrical", "Mathematics", "Mechanical", "Physics", "Statistics",
];
const FIRST_NAMES = [
  "Aarav", "Priya", "Liam", "Maya", "Noah", "Ananya", "Lucas", "Zoe",
  "Ethan", "Kavya", "Mateo", "Hana", "David", "Nadia", "Rohan", "Claire",
  "Daniel", "Sofia", "Arjun", "Elena",
];
const LAST_NAMES = [
  "Sharma", "Patel", "Carter", "Kim", "Brooks", "Nair", "Silva", "Bennett",
  "Singh", "Ibrahim", "Chen", "Sato", "Okafor", "Murphy", "Verma", "Diaz",
  "Hughes", "Kulkarni", "Rossi", "Park",
];

// Deterministic fast PRNG (Mulberry32) mirroring SplittableRandom seeding.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class AttendanceQueryService {
  readonly config: AttendanceConfig;
  readonly repository: AttendanceRepository;

  constructor(config: AttendanceConfig, repository: AttendanceRepository) {
    this.config = config;
    this.repository = repository;
  }

  seed(count = this.config.datasetSize, randomSeed = 20260022): TimedResult<number> {
    const start = performance.now();
    this.repository.clear();
    const rand = mulberry32(randomSeed);

    for (let i = 1; i <= count; i++) {
      const id = `STU-${String(i).padStart(6, "0")}`;
      const name = `${FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)]}`;
      const dept = DEPARTMENTS[Math.floor(rand() * DEPARTMENTS.length)];
      const totalClasses = 60 + Math.floor(rand() * 41);
      const band = Math.floor(rand() * 100);
      let attended: number;
      if (band < 12) {
        attended = Math.floor(totalClasses * (0.48 + rand() * 0.26));
      } else if (band < 32) {
        attended = Math.floor(totalClasses * (0.74 + rand() * 0.1));
      } else {
        attended = Math.floor(totalClasses * (0.84 + rand() * 0.16));
      }
      attended = Math.min(totalClasses, Math.max(0, attended));
      const pct = Math.round(((attended * 100.0) / totalClasses) * 100.0) / 100.0;
      const record: AttendanceRecord = Object.freeze({
        studentId: id,
        studentName: name,
        department: dept,
        classesAttended: attended,
        totalClasses,
        attendancePercent: pct,
      });
      this.repository.save(id, record);
    }

    this.repository.findAllSorted();
    const elapsedMs = performance.now() - start;
    return { value: this.repository.size(), elapsedMs };
  }

  lookupById(rawStudentId: string): TimedResult<AttendanceRecord | undefined> {
    const id = InputValidator.requireValidKey(rawStudentId, this.config.maxKeyLength, "studentId");
    const start = performance.now();
    const value = this.repository.findById(id);
    return { value, elapsedMs: performance.now() - start };
  }

  filterAndSort(criteria: QueryCriteria): TimedResult<PageResult<AttendanceRecord>> {
    const rawDept = criteria.department ?? "";
    const cleanedDept = InputValidator.stripControlCharacters(rawDept);
    const departmentFilter =
      cleanedDept.length === 0 || cleanedDept.toUpperCase() === "ALL"
        ? ""
        : InputValidator.requireValidKey(cleanedDept, this.config.maxKeyLength, "department");

    const sanitizedQuery = InputValidator.validateOptionalQuery(
      criteria.searchQuery ?? "",
      this.config.maxQueryLength
    );
    const queryLower = sanitizedQuery.toLowerCase();
    const minPct =
      criteria.minAttendance == null
        ? null
        : InputValidator.requirePercentage(criteria.minAttendance, "minAttendance");
    const sortOrder: SortOrder = criteria.sortOrder ?? "ATTENDANCE_DESC";
    const pageSize = InputValidator.clampPageSize(
      criteria.pageSize ?? this.config.defaultPageSize,
      this.config.defaultPageSize,
      this.config.maxPageSize
    );

    const start = performance.now();
    const isUnfiltered =
      departmentFilter.length === 0 &&
      queryLower.length === 0 &&
      minPct === null &&
      !criteria.belowThresholdOnly;

    let working: readonly AttendanceRecord[];
    if (isUnfiltered && sortOrder === "ATTENDANCE_DESC") {
      working = this.repository.findAllSorted();
    } else {
      const candidates =
        departmentFilter.length === 0
          ? this.repository.findAll()
          : this.repository.findByDepartment(departmentFilter);
      const filtered: AttendanceRecord[] = [];
      const threshold = this.config.minAttendanceThreshold;
      for (let i = 0; i < candidates.length; i++) {
        const rec = candidates[i];
        if (criteria.belowThresholdOnly && rec.attendancePercent >= threshold) continue;
        if (minPct !== null && rec.attendancePercent < minPct) continue;
        if (queryLower.length > 0) {
          if (
            !rec.studentId.toLowerCase().includes(queryLower) &&
            !rec.studentName.toLowerCase().includes(queryLower)
          ) {
            continue;
          }
        }
        filtered.push(rec);
      }
      filtered.sort(compareByOrder(sortOrder));
      working = filtered;
    }

    const pageResult = this.paginate(working, criteria.page ?? 1, pageSize);
    return { value: pageResult, elapsedMs: performance.now() - start };
  }

  summarizeByDepartment(): TimedResult<readonly DepartmentSummary[]> {
    const start = performance.now();
    const threshold = this.config.minAttendanceThreshold;
    const summaries: DepartmentSummary[] = [];

    for (const dept of this.repository.getDepartments()) {
      const records = this.repository.findByDepartment(dept);
      if (records.length === 0) continue;
      let sum = 0;
      let min = Infinity;
      let max = -Infinity;
      let below = 0;
      for (let i = 0; i < records.length; i++) {
        const pct = records[i].attendancePercent;
        sum += pct;
        if (pct < min) min = pct;
        if (pct > max) max = pct;
        if (pct < threshold) below++;
      }
      summaries.push(
        Object.freeze({
          department: dept,
          studentCount: records.length,
          averageAttendance: Math.round((sum / records.length) * 100) / 100,
          minAttendance: min,
          maxAttendance: max,
          belowThresholdCount: below,
        })
      );
    }

    return { value: Object.freeze(summaries), elapsedMs: performance.now() - start };
  }

  paginate<T>(source: readonly T[], requestedPage: number, requestedPageSize: number): PageResult<T> {
    const pageSize = InputValidator.clampPageSize(
      requestedPageSize,
      this.config.defaultPageSize,
      this.config.maxPageSize
    );
    const totalItems = source.length;
    const totalPages = totalItems === 0 ? 1 : Math.ceil(totalItems / pageSize);
    const page = InputValidator.clampPage(requestedPage, totalPages);
    if (totalItems === 0) {
      return Object.freeze({ items: Object.freeze([]), page: 1, pageSize, totalItems: 0, totalPages: 1 });
    }
    const from = (page - 1) * pageSize;
    const to = Math.min(from + pageSize, totalItems);
    return Object.freeze({
      items: Object.freeze(source.slice(from, to)),
      page,
      pageSize,
      totalItems,
      totalPages,
    });
  }
}

export interface BenchmarkSnapshot {
  seedMs: number;
  seededCount: number;
  lookupMs: number;
  lookupStudentId: string;
  lookupName: string;
  filterSortMs: number;
  filterSortMatches: number;
  summarizeMs: number;
  departments: readonly DepartmentSummary[];
  distributionBuckets: readonly { label: string; count: number; isBelow: boolean }[];
  totalBelowThreshold: number;
  overallAverage: number;
  sortedCacheRebuilds: number;
}

export function buildBenchmarkSnapshot(service: AttendanceQueryService, seedMsOverride?: number): BenchmarkSnapshot {
  const seedMs = seedMsOverride ?? service.seed().elapsedMs;
  const lookup = service.lookupById("STU-025000");
  const filterSort = service.filterAndSort({
    department: "ComputerScience",
    searchQuery: "a",
    belowThresholdOnly: true,
    sortOrder: "ATTENDANCE_ASC",
    page: 1,
    pageSize: 50,
  });
  const summary = service.summarizeByDepartment();

  const buckets = [
    { label: "< 60%", count: 0, isBelow: true },
    { label: "60–74.9%", count: 0, isBelow: true },
    { label: "75–84.9%", count: 0, isBelow: false },
    { label: "85–94.9%", count: 0, isBelow: false },
    { label: "95–100%", count: 0, isBelow: false },
  ];
  let totalBelow = 0;
  let sumAll = 0;
  const all = service.repository.findAllSorted();
  const threshold = service.config.minAttendanceThreshold;
  for (let i = 0; i < all.length; i++) {
    const pct = all[i].attendancePercent;
    sumAll += pct;
    if (pct < threshold) totalBelow++;
    if (pct < 60) buckets[0].count++;
    else if (pct < 75) buckets[1].count++;
    else if (pct < 85) buckets[2].count++;
    else if (pct < 95) buckets[3].count++;
    else buckets[4].count++;
  }

  return {
    seedMs,
    seededCount: service.repository.size(),
    lookupMs: lookup.elapsedMs,
    lookupStudentId: "STU-025000",
    lookupName: lookup.value?.studentName ?? "NOT_FOUND",
    filterSortMs: filterSort.elapsedMs,
    filterSortMatches: filterSort.value.totalItems,
    summarizeMs: summary.elapsedMs,
    departments: summary.value,
    distributionBuckets: buckets,
    totalBelowThreshold: totalBelow,
    overallAverage: all.length > 0 ? Math.round((sumAll / all.length) * 100) / 100 : 0,
    sortedCacheRebuilds: service.repository.getSortedCacheRebuildCount(),
  };
}

export interface MirrorTestOutcome {
  name: string;
  junitEquivalent: string;
  passed: boolean;
  elapsedMs: number;
  detail: string;
}

function assertThrows(fn: () => void, label: string): void {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  if (!threw) {
    throw new Error(`Expected exception for: ${label}`);
  }
}

export function runMirrorTestSuite(
  config: AttendanceConfig,
  liveBenchmark: BenchmarkSnapshot
): MirrorTestOutcome[] {
  const cases: { name: string; junitEquivalent: string; run: () => string }[] = [
    {
      name: "Rejects null, blank, control-only, and oversized keys",
      junitEquivalent: "rejectsInvalidKeysAndValues()",
      run: () => {
        const repo = new AttendanceRepository(config.maxKeyLength);
        const valid: AttendanceRecord = Object.freeze({
          studentId: "STU-000001",
          studentName: "Aarav Sharma",
          department: "Physics",
          classesAttended: 80,
          totalClasses: 100,
          attendancePercent: 80,
        });
        assertThrows(() => repo.insert(null as unknown as string, valid), "null key");
        assertThrows(() => repo.insert("   ", valid), "blank key");
        assertThrows(() => repo.insert("\u0000\u0007\n\t", valid), "control-only key");
        assertThrows(() => repo.insert("K".repeat(config.maxKeyLength + 1), valid), "oversized key");
        assertThrows(() => repo.insert("STU-999999", valid), "mismatched key");
        return "5 invalid key assertions rejected cleanly";
      },
    },
    {
      name: "Rejects duplicate insert and migrates department on save",
      junitEquivalent: "handlesDuplicateKeysAndUpdates()",
      run: () => {
        const repo = new AttendanceRepository(config.maxKeyLength);
        const rec1: AttendanceRecord = {
          studentId: "STU-000100",
          studentName: "Maya Kim",
          department: "Physics",
          classesAttended: 85,
          totalClasses: 100,
          attendancePercent: 85,
        };
        const rec2: AttendanceRecord = { ...rec1, department: "Biology", attendancePercent: 92 };
        repo.insert(rec1.studentId, rec1);
        assertThrows(() => repo.insert(rec2.studentId, rec2), "duplicate key insert");
        repo.save(rec2.studentId, rec2);
        if (repo.getDepartments().join(",") !== "Biology") {
          throw new Error("Old Physics bucket was not pruned");
        }
        return "Duplicate rejected; save migrated bucket Physics -> Biology";
      },
    },
    {
      name: "Empty repository returns safe snapshots and page metadata",
      junitEquivalent: "handlesEmptyRepositoryGracefully()",
      run: () => {
        const repo = new AttendanceRepository(config.maxKeyLength);
        const svc = new AttendanceQueryService(config, repo);
        const page = svc.filterAndSort({}).value;
        if (page.totalItems !== 0 || page.page !== 1 || page.totalPages !== 1) {
          throw new Error("Unexpected empty page metadata");
        }
        if (svc.summarizeByDepartment().value.length !== 0) {
          throw new Error("Expected empty department summary");
        }
        return "totalItems=0, page=1, totalPages=1, summary=[]";
      },
    },
    {
      name: "Secondary index and sorted department list stay consistent",
      junitEquivalent: "maintainsSecondaryIndexConsistency()",
      run: () => {
        const repo = new AttendanceRepository(config.maxKeyLength);
        const base = { totalClasses: 100, classesAttended: 80, attendancePercent: 80 };
        repo.save("STU-01", { studentId: "STU-01", studentName: "Noah", department: "Mathematics", ...base });
        repo.save("STU-02", { studentId: "STU-02", studentName: "Zoe", department: "Aerospace", ...base });
        repo.save("STU-03", { studentId: "STU-03", studentName: "Rohan", department: "ComputerScience", ...base });
        repo.deleteById("STU-02");
        if (repo.getDepartments().join(",") !== "ComputerScience,Mathematics") {
          throw new Error("Aerospace was not removed after deleting last student");
        }
        if (repo.getIndexedDepartmentMemberCount() !== repo.size()) {
          throw new Error("Secondary index count diverged from primary store");
        }
        return "Sorted departments updated & empty bucket pruned (2 active)";
      },
    },
    {
      name: "Sorted ArrayList cache invalidates strictly on writes",
      junitEquivalent: "invalidatesSortedCacheOnMutation()",
      run: () => {
        const repo = new AttendanceRepository(config.maxKeyLength);
        repo.save("STU-01", { studentId: "STU-01", studentName: "A", department: "Physics", classesAttended: 60, totalClasses: 100, attendancePercent: 60 });
        repo.findAllSorted();
        repo.findAllSorted();
        if (repo.getSortedCacheRebuildCount() !== 1) {
          throw new Error("Repeated read triggered unnecessary sort rebuild");
        }
        repo.save("STU-02", { studentId: "STU-02", studentName: "B", department: "Physics", classesAttended: 95, totalClasses: 100, attendancePercent: 95 });
        if (!repo.isSortedCacheDirty()) {
          throw new Error("Write did not mark sorted cache dirty");
        }
        repo.findAllSorted();
        if (repo.getSortedCacheRebuildCount() !== 2) {
          throw new Error("Expected rebuild count 2 after mutation");
        }
        return "Read reused cache (1 rebuild); mutation triggered rebuild #2";
      },
    },
    {
      name: "Returned collections are strictly immutable",
      junitEquivalent: "enforcesUnmodifiableReturns()",
      run: () => {
        const repo = new AttendanceRepository(config.maxKeyLength);
        const svc = new AttendanceQueryService(config, repo);
        const rec: AttendanceRecord = {
          studentId: "STU-01",
          studentName: "Claire Diaz",
          department: "Physics",
          classesAttended: 90,
          totalClasses: 100,
          attendancePercent: 90,
        };
        repo.save(rec.studentId, rec);
        const all = repo.findAll() as AttendanceRecord[];
        const keys = repo.findAllKeys() as Set<string>;
        const sorted = repo.findAllSorted() as AttendanceRecord[];
        const depts = repo.getDepartments() as string[];
        const page = svc.filterAndSort({}).value;
        assertThrows(() => all.push(rec), "findAll().push");
        assertThrows(() => keys.add("STU-99"), "findAllKeys().add");
        assertThrows(() => sorted.pop(), "findAllSorted().pop");
        assertThrows(() => depts.push("History"), "getDepartments().push");
        assertThrows(() => (page.items as AttendanceRecord[]).push(rec), "page.items.push");
        return "5 unmodifiable collection mutation attempts threw exceptions";
      },
    },
    {
      name: "Control-char stripping, oversized query rejection & clamping",
      junitEquivalent: "sanitizesQueriesAndClampsPagination()",
      run: () => {
        const cleaned = InputValidator.stripControlCharacters("\u0000  STU-\u00070001\n\t\u007F ");
        if (cleaned !== "STU-0001") throw new Error(`Unexpected sanitized string: ${cleaned}`);
        assertThrows(
          () => InputValidator.validateOptionalQuery("q".repeat(config.maxQueryLength + 1), config.maxQueryLength),
          "oversized query"
        );
        assertThrows(
          () => InputValidator.validateOptionalQuery("\u0000".repeat(config.maxQueryLength * 2 + 5), config.maxQueryLength),
          "padded payload"
        );
        const lowSize = InputValidator.clampPageSize(0, config.defaultPageSize, config.maxPageSize);
        const highSize = InputValidator.clampPageSize(50_000, config.defaultPageSize, config.maxPageSize);
        const clampedPage = InputValidator.clampPage(999, 12);
        if (lowSize !== config.defaultPageSize || highSize !== config.maxPageSize || clampedPage !== 12) {
          throw new Error("Pagination clamping mismatch");
        }
        return `Stripped -> "${cleaned}"; clamped sizes [${lowSize}, ${highSize}], page=12`;
      },
    },
    {
      name: "Live 50,000-record seed, lookup & filter/sort timing budgets",
      junitEquivalent: "meetsFiftyThousandRecordTimingBudgets()",
      run: () => {
        if (liveBenchmark.seededCount !== config.datasetSize) {
          throw new Error(`Expected ${config.datasetSize} seeded records`);
        }
        const ok =
          liveBenchmark.seedMs <= config.seedBudgetMs &&
          liveBenchmark.lookupMs <= config.indexLookupBudgetMs &&
          liveBenchmark.filterSortMs <= config.sortFilterBudgetMs;
        const summary = `seed=${liveBenchmark.seedMs.toFixed(1)}ms/${config.seedBudgetMs}ms, lookup=${liveBenchmark.lookupMs.toFixed(3)}ms/${config.indexLookupBudgetMs}ms, filter=${liveBenchmark.filterSortMs.toFixed(1)}ms/${config.sortFilterBudgetMs}ms`;
        if (!ok) {
          throw new Error(`Exceeded configured budget: ${summary}`);
        }
        return summary;
      },
    },
  ];

  return cases.map((tc) => {
    const start = performance.now();
    try {
      const detail = tc.run();
      return {
        name: tc.name,
        junitEquivalent: tc.junitEquivalent,
        passed: true,
        elapsedMs: performance.now() - start,
        detail,
      };
    } catch (err) {
      return {
        name: tc.name,
        junitEquivalent: tc.junitEquivalent,
        passed: false,
        elapsedMs: performance.now() - start,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  });
}
