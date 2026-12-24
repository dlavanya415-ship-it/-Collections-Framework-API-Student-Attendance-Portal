export function DesignNotesView() {
  const architectureRows = [
    { layer: "Config", artifact: "AttendanceConfig", ds: "Java 21 record + Properties", detail: "NOFOLLOW_LINKS, 64 KB size cap, fail-fast bounds checks" },
    { layer: "Validation", artifact: "InputValidator", ds: "Compiled regex + clamp helpers", detail: "Strips ASCII 0x00–0x1F & 0x7F; caps raw query at 2× maxLength" },
    { layer: "Contract", artifact: "Repository<K, V>", ds: "Generic interface", detail: "Unmodifiable snapshot contracts on every read path" },
    { layer: "Base Store", artifact: "InMemoryIndexedRepository<K, V>", ds: "HashMap, HashSet, sorted ArrayList", detail: "O(1) lookup, lazy Comparator cache with dirty flag" },
    { layer: "Domain Repo", artifact: "AttendanceRepository", ds: "Map<String, Set<String>> + TreeSet", detail: "Secondary department index with bucket migration & pruning" },
    { layer: "Service", artifact: "AttendanceQueryService", ds: "TreeMap + SplittableRandom", detail: "Seeds 50k records, System.nanoTime() timings, clamped paging" },
    { layer: "CI / Script", artifact: "ci.yml & run.sh", ds: "GitHub Actions (on: push)", detail: "Temurin Java 21, Maven cache, mvn -B verify + JAR smoke run" },
  ];

  const securityChecks = [
    { title: "Collection immutability", detail: "Every returned collection is wrapped with Collections.unmodifiableList, unmodifiableSet, unmodifiableSortedSet, or unmodifiableMap. Mutation attempts throw UnsupportedOperationException." },
    { title: "Immutable value records", detail: "AttendanceRecord, DepartmentSummary, PageResult, TimedResult, QueryCriteria, and AttendanceConfig use Java 21 records; PageResult defensively copies its backing list." },
    { title: "Input hygiene & bounds", detail: "Null, blank, control-character-only, and oversized keys/queries fail fast with ValidationException. ASCII control characters are stripped before lookup or matching." },
    { title: "Safe config loading", detail: "AttendanceConfig.load(Path) normalizes paths, uses LinkOption.NOFOLLOW_LINKS, requires a regular file under 64 KB, and validates numeric types and finite ranges." },
    { title: "No hardcoded secrets", detail: "Zero API keys, tokens, or passwords appear in source, tests, attendance.properties, or GitHub Actions workflows." },
    { title: "Strict compiler hardening", detail: "pom.xml enables -Xlint:all and -Werror on Java 21 release bytecode to catch unchecked casts, raw types, this-escape, and unused symbols at compile time." },
  ];

  const tradeOffs = [
    { area: "Primary store", chosen: "HashMap<K, V>", alternative: "TreeMap<K, V>", tradeOff: "O(1) average lookup beats O(log n) for ID lookups; sorted order is served separately by the cached ArrayList and TreeSet." },
    { area: "Sorted read path", chosen: "Cached ArrayList + dirty flag", alternative: "Live TreeSet<V>", tradeOff: "Bulk sorting 50k items once is CPU-cache-friendly and avoids 50k tree rotations during seeding. Write-heavy traffic pays sort cost only on next read." },
    { area: "Department filtering", chosen: "Secondary Map<String, Set<String>>", alternative: "Full 50k scan", tradeOff: "Reduces department queries by ~10× (to ~5k candidates) at the cost of O(1) index maintenance on save/delete." },
    { area: "Key equality model", chosen: "Natural TreeSet<>() order", alternative: "CASE_INSENSITIVE_ORDER", tradeOff: "Ensures compareTo == 0 matches HashMap String.equals() so department buckets never drift on case variations." },
    { area: "Runtime model", chosen: "Single-JVM in-memory", alternative: "PostgreSQL / RDBMS", tradeOff: "Zero external services and sub-millisecond reads; lacks cross-process durability and concurrent transactions." },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Design Notes, Security & Trade-offs
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Engineering summary matching <code className="font-mono text-xs text-slate-800">README.md</code>, including the honest runtime verification note.
        </p>
      </div>

      {/* Environment note */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          Local Verification & One-Command Execution
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Java 21 and Maven are not installed inside this browser preview container, so JVM <code className="font-mono text-xs">System.nanoTime()</code> results are never fabricated. On any machine with JDK 21 and Maven 3.9+, run the full test, package, and benchmark flow with:
        </p>
        <div className="mt-3 overflow-x-auto rounded-md bg-slate-950 px-4 py-3 font-mono text-xs text-slate-100">
          <div>./run.sh</div>
          <div className="mt-1 text-slate-400"># Equivalent: mvn -B verify &amp;&amp; java -jar target/student-attendance-portal-1.0.0.jar config/attendance.properties</div>
        </div>
      </div>

      {/* Architecture table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-semibold text-slate-900">Collections Architecture</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-5 py-3">Layer</th>
                <th className="px-4 py-3">Artifact</th>
                <th className="px-4 py-3">Structures Used</th>
                <th className="px-5 py-3">Guarantee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {architectureRows.map((row) => (
                <tr key={row.layer} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5 font-medium text-slate-900">{row.layer}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-800">{row.artifact}</td>
                  <td className="px-4 py-2.5 text-slate-700">{row.ds}</td>
                  <td className="px-5 py-2.5 text-slate-600">{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security Check */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">Security & Hygiene Check</h2>
        <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
          {securityChecks.map((item) => (
            <div key={item.title} className="border-t border-slate-100 pt-3">
              <div className="text-sm font-medium text-slate-900">{item.title}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Trade-offs Report */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-semibold text-slate-900">Data-Structure Trade-offs</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-5 py-3">Area</th>
                <th className="px-4 py-3">Chosen</th>
                <th className="px-4 py-3">Alternative</th>
                <th className="px-5 py-3">Rationale & Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tradeOffs.map((row) => (
                <tr key={row.area} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5 font-medium text-slate-900 whitespace-nowrap">{row.area}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">{row.chosen}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500 whitespace-nowrap">{row.alternative}</td>
                  <td className="px-5 py-2.5 text-slate-600">{row.tradeOff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
