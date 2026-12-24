import { RefreshCw, ArrowUpRight } from "lucide-react";
import type { AttendanceConfig, BenchmarkSnapshot } from "../engine/attendanceMirror";

interface OverviewViewProps {
  config: AttendanceConfig;
  benchmark: BenchmarkSnapshot;
  isRunning: boolean;
  onRerunBenchmark: () => void;
  onSelectDepartment: (department: string) => void;
}

export function OverviewView({
  config,
  benchmark,
  isRunning,
  onRerunBenchmark,
  onSelectDepartment,
}: OverviewViewProps) {
  const maxBucketCount = Math.max(1, ...benchmark.distributionBuckets.map((b) => b.count));

  const timings = [
    {
      label: "Seed + Index + Initial Sort",
      actualMs: benchmark.seedMs,
      budgetMs: config.seedBudgetMs,
      formatted: `${benchmark.seedMs.toFixed(1)} ms`,
      detail: `${benchmark.seededCount.toLocaleString()} records · ${benchmark.sortedCacheRebuilds} sort build`,
    },
    {
      label: "Primary Index Lookup (O(1))",
      actualMs: benchmark.lookupMs,
      budgetMs: config.indexLookupBudgetMs,
      formatted: `${benchmark.lookupMs.toFixed(3)} ms`,
      detail: `${benchmark.lookupStudentId} -> ${benchmark.lookupName}`,
    },
    {
      label: "Secondary Filter + Sort + Page",
      actualMs: benchmark.filterSortMs,
      budgetMs: config.sortFilterBudgetMs,
      formatted: `${benchmark.filterSortMs.toFixed(2)} ms`,
      detail: `${benchmark.filterSortMatches.toLocaleString()} matches (ComputerScience, <${config.minAttendanceThreshold}%)`,
    },
    {
      label: "Sorted Department Summary",
      actualMs: benchmark.summarizeMs,
      budgetMs: null,
      formatted: `${benchmark.summarizeMs.toFixed(2)} ms`,
      detail: `${benchmark.departments.length} departments · TreeSet/TreeMap order`,
    },
  ];

  const configRows = [
    { key: "attendance.dataset.size", value: config.datasetSize.toLocaleString(), note: "Seeded student records" },
    { key: "attendance.min.threshold", value: `${config.minAttendanceThreshold.toFixed(1)}%`, note: "Below-threshold alert cutoff" },
    { key: "attendance.page.default.size", value: String(config.defaultPageSize), note: "Fallback when pageSize <= 0" },
    { key: "attendance.page.max.size", value: String(config.maxPageSize), note: "Upper clamp limit" },
    { key: "attendance.query.max.length", value: `${config.maxQueryLength} chars`, note: "Raw cap 2× before stripping" },
    { key: "attendance.key.max.length", value: `${config.maxKeyLength} chars`, note: "Student ID & department key cap" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            50,000-Record Portal Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live browser mirror of the Java 21 <code className="font-mono text-xs text-slate-800">InMemoryIndexedRepository</code> and <code className="font-mono text-xs text-slate-800">AttendanceQueryService</code>. Overall average {benchmark.overallAverage.toFixed(2)}% · {benchmark.totalBelowThreshold.toLocaleString()} below {config.minAttendanceThreshold.toFixed(0)}%.
          </p>
        </div>
        <button
          type="button"
          onClick={onRerunBenchmark}
          disabled={isRunning}
          className="inline-flex items-center gap-2 self-start rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${isRunning ? "animate-spin" : ""}`} />
          Re-run Benchmark
        </button>
      </div>

      {/* Measured Timing Budgets Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {timings.map((item) => {
          const within = item.budgetMs === null || item.actualMs <= item.budgetMs;
          const pct =
            item.budgetMs === null
              ? 0
              : Math.min(100, Math.max(2, (item.actualMs / item.budgetMs) * 100));
          return (
            <div
              key={item.label}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4"
            >
              <div>
                <div className="text-xs font-medium text-slate-500">{item.label}</div>
                <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                  {item.formatted}
                </div>
                <div className="mt-1 text-xs text-slate-600">{item.detail}</div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100">
                {item.budgetMs !== null ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-500 tabular-nums">
                        Budget {item.budgetMs} ms
                      </span>
                      <span
                        className={`font-medium ${
                          within ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {within ? "Within Budget" : "Over Budget"}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          within ? "bg-emerald-600" : "bg-red-600"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">
                    Measured via <code className="font-mono">performance.now()</code> (JVM uses <code className="font-mono">System.nanoTime()</code>)
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Middle split: Attendance distribution + Active Properties */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 items-stretch">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">
              Attendance Distribution ({benchmark.seededCount.toLocaleString()} Records)
            </h2>
            <span className="text-xs text-slate-500">
              Cutoff {config.minAttendanceThreshold.toFixed(1)}%
            </span>
          </div>
          <div className="mt-5 space-y-3.5">
            {benchmark.distributionBuckets.map((bucket) => {
              const widthPct = (bucket.count / maxBucketCount) * 100;
              const sharePct =
                benchmark.seededCount > 0
                  ? (bucket.count / benchmark.seededCount) * 100
                  : 0;
              return (
                <div key={bucket.label} className="grid grid-cols-[88px_1fr_112px] items-center gap-3 text-xs">
                  <span className="font-mono text-slate-700 tabular-nums">{bucket.label}</span>
                  <div className="h-6 w-full overflow-hidden rounded bg-slate-100">
                    <div
                      className={`h-full transition-opacity ${
                        bucket.isBelow ? "bg-amber-600" : "bg-blue-700"
                      }`}
                      style={{ width: `${Math.max(1.5, widthPct)}%` }}
                    />
                  </div>
                  <span className="text-right font-mono text-slate-700 tabular-nums">
                    {bucket.count.toLocaleString()} ({sharePct.toFixed(1)}%)
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" aria-hidden="true" />
              Below threshold (&lt; {config.minAttendanceThreshold.toFixed(0)}%)
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-700" aria-hidden="true" />
              At or above threshold (&ge; {config.minAttendanceThreshold.toFixed(0)}%)
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">
            Active Properties
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 font-mono">
            config/attendance.properties
          </p>
          <dl className="mt-4 divide-y divide-slate-100 text-xs">
            {configRows.map((row) => (
              <div key={row.key} className="flex items-start justify-between gap-3 py-2.5">
                <dt className="min-w-0">
                  <div className="font-mono text-slate-800 truncate">{row.key}</div>
                  <div className="text-slate-500">{row.note}</div>
                </dt>
                <dd className="font-mono font-medium text-slate-900 tabular-nums shrink-0">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Sorted Department Summary Table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Sorted Department Summary
            </h2>
            <p className="text-xs text-slate-500">
              Maintained by secondary index <code className="font-mono">Map&lt;String, Set&lt;String&gt;&gt;</code> and sorted <code className="font-mono">TreeSet&lt;String&gt;</code>. Select a row to inspect records.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-5 py-3">Department</th>
                <th className="px-4 py-3 text-right">Students</th>
                <th className="px-4 py-3 text-right">Average</th>
                <th className="px-4 py-3 text-right">Min</th>
                <th className="px-4 py-3 text-right">Max</th>
                <th className="px-4 py-3 text-right">Below {config.minAttendanceThreshold.toFixed(0)}%</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {benchmark.departments.map((dept) => {
                const riskRate = (dept.belowThresholdCount / dept.studentCount) * 100;
                return (
                  <tr
                    key={dept.department}
                    className="transition-colors hover:bg-slate-50"
                  >
                    <td className="px-5 py-2.5 font-medium text-slate-900">
                      {dept.department}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {dept.studentCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {dept.averageAttendance.toFixed(2)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                      {dept.minAttendance.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                      {dept.maxAttendance.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700 tabular-nums">
                      {dept.belowThresholdCount.toLocaleString()} ({riskRate.toFixed(1)}%)
                    </td>
                    <td className="px-5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectDepartment(dept.department)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                      >
                        Inspect
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
