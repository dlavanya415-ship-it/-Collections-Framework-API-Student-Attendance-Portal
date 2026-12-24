import { useMemo, useState } from "react";
import { Search, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import {
  AttendanceQueryService,
  AttendanceRecord,
  InputValidator,
  SortOrder,
  ValidationException,
} from "../engine/attendanceMirror";

interface ExplorerViewProps {
  service: AttendanceQueryService;
  initialDepartment: string;
  onResetInitialDepartment: () => void;
}

const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "ATTENDANCE_DESC", label: "Attendance (High to Low)" },
  { value: "ATTENDANCE_ASC", label: "Attendance (Low to High)" },
  { value: "NAME_ASC", label: "Student Name (A to Z)" },
  { value: "STUDENT_ID_ASC", label: "Student ID (Ascending)" },
];

export function ExplorerView({
  service,
  initialDepartment,
  onResetInitialDepartment,
}: ExplorerViewProps) {
  const { config, repository } = service;
  const departments = useMemo(() => repository.getDepartments(), [repository]);

  const [lookupInput, setLookupInput] = useState("STU-025000");
  const [lookupState, setLookupState] = useState<{
    record: AttendanceRecord | null;
    elapsedMs: number | null;
    error: string | null;
    queriedId: string | null;
  }>({ record: null, elapsedMs: null, error: null, queriedId: null });

  const [department, setDepartment] = useState(initialDepartment || "ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [minAttendanceText, setMinAttendanceText] = useState("");
  const [belowThresholdOnly, setBelowThresholdOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<SortOrder>("ATTENDANCE_DESC");
  const [requestedPage, setRequestedPage] = useState(1);
  const [pageSizeInput, setPageSizeInput] = useState(String(config.defaultPageSize));

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const sanitized = InputValidator.requireValidKey(lookupInput, config.maxKeyLength, "studentId");
      const res = service.lookupById(lookupInput);
      setLookupState({
        record: res.value ?? null,
        elapsedMs: res.elapsedMs,
        error: null,
        queriedId: sanitized,
      });
    } catch (err) {
      setLookupState({
        record: null,
        elapsedMs: null,
        error: err instanceof Error ? err.message : "Invalid student ID",
        queriedId: null,
      });
    }
  };

  const queryOutcome = useMemo(() => {
    const parsedMin =
      minAttendanceText.trim() === "" ? null : Number(minAttendanceText.trim());
    const parsedPageSize = Number(pageSizeInput);
    try {
      if (parsedMin !== null && Number.isNaN(parsedMin)) {
        throw new ValidationException("minAttendance must be a valid number between 0 and 100");
      }
      const res = service.filterAndSort({
        department,
        searchQuery,
        minAttendance: parsedMin,
        belowThresholdOnly,
        sortOrder,
        page: requestedPage,
        pageSize: Number.isNaN(parsedPageSize) ? config.defaultPageSize : parsedPageSize,
      });
      return {
        page: res.value,
        elapsedMs: res.elapsedMs,
        error: null as string | null,
      };
    } catch (err) {
      return {
        page: null,
        elapsedMs: null,
        error: err instanceof Error ? err.message : "Invalid query parameters",
      };
    }
  }, [
    service,
    department,
    searchQuery,
    minAttendanceText,
    belowThresholdOnly,
    sortOrder,
    requestedPage,
    pageSizeInput,
    config.defaultPageSize,
  ]);

  const sanitizedPreview = InputValidator.stripControlCharacters(searchQuery);
  const controlCharsStripped = searchQuery.trim() !== sanitizedPreview;

  const handleResetFilters = () => {
    setDepartment("ALL");
    setSearchQuery("");
    setMinAttendanceText("");
    setBelowThresholdOnly(false);
    setSortOrder("ATTENDANCE_DESC");
    setRequestedPage(1);
    setPageSizeInput(String(config.defaultPageSize));
    onResetInitialDepartment();
  };

  const statusForPercent = (pct: number) => {
    if (pct < config.minAttendanceThreshold) {
      return { label: "Below Threshold", className: "text-red-700" };
    }
    if (pct < config.minAttendanceThreshold + 10) {
      return { label: "Borderline", className: "text-amber-700" };
    }
    return { label: "Nominal", className: "text-emerald-700" };
  };

  const requestedNumericSize = Number(pageSizeInput);
  const isPageSizeClamped =
    queryOutcome.page !== null &&
    pageSizeInput.trim() !== "" &&
    !Number.isNaN(requestedNumericSize) &&
    requestedNumericSize !== queryOutcome.page.pageSize;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Record Explorer
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Query {repository.size().toLocaleString()} indexed records with O(1) ID lookup, secondary department filtering, control-character sanitization, and clamped pagination.
        </p>
      </div>

      {/* O(1) Direct Key Lookup */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              Primary Index Lookup (O(1) HashMap)
            </h2>
            <p className="text-xs text-slate-500">
              Validates key length (&le; {config.maxKeyLength} chars) and strips ASCII control characters before probing.
            </p>
          </div>
          <form onSubmit={handleLookup} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="e.g. STU-025000"
              aria-label="Student ID lookup"
              className="w-52 rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Search className="h-4 w-4" />
              Lookup ID
            </button>
          </form>
        </div>

        {lookupState.error && (
          <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            <span className="font-medium">ValidationException:</span> {lookupState.error}
          </div>
        )}

        {lookupState.queriedId && !lookupState.error && (
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 pt-3 text-sm">
            {lookupState.record ? (
              <>
                <span className="font-mono font-medium text-slate-900">
                  {lookupState.record.studentId}
                </span>
                <span className="text-slate-800">{lookupState.record.studentName}</span>
                <span className="text-slate-600">{lookupState.record.department}</span>
                <span className="font-mono text-slate-700 tabular-nums">
                  {lookupState.record.classesAttended}/{lookupState.record.totalClasses} classes ({lookupState.record.attendancePercent.toFixed(2)}%)
                </span>
                <span className={statusForPercent(lookupState.record.attendancePercent).className + " text-xs font-medium"}>
                  {statusForPercent(lookupState.record.attendancePercent).label}
                </span>
              </>
            ) : (
              <span className="text-slate-600">
                No record found for <code className="font-mono">{lookupState.queriedId}</code>.
              </span>
            )}
            <span className="ml-auto font-mono text-xs text-slate-500 tabular-nums">
              {lookupState.elapsedMs?.toFixed(3)} ms
            </span>
          </div>
        )}
      </div>

      {/* Filter & Sort Controls */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 p-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
            <div className="xl:col-span-2">
              <label htmlFor="explorer-search" className="block text-xs font-medium text-slate-600 mb-1">
                Search ID or Name (max {config.maxQueryLength} chars)
              </label>
              <input
                id="explorer-search"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setRequestedPage(1);
                }}
                placeholder="e.g. Maya or STU-0012"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div>
              <label htmlFor="explorer-dept" className="block text-xs font-medium text-slate-600 mb-1">
                Department Index
              </label>
              <select
                id="explorer-dept"
                value={department}
                onChange={(e) => {
                  setDepartment(e.target.value);
                  setRequestedPage(1);
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              >
                <option value="ALL">All Departments ({repository.size().toLocaleString()})</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="explorer-sort" className="block text-xs font-medium text-slate-600 mb-1">
                Comparator Sort Order
              </label>
              <select
                id="explorer-sort"
                value={sortOrder}
                onChange={(e) => {
                  setSortOrder(e.target.value as SortOrder);
                  setRequestedPage(1);
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="explorer-min" className="block text-xs font-medium text-slate-600 mb-1">
                Min Attendance (%)
              </label>
              <input
                id="explorer-min"
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={minAttendanceText}
                onChange={(e) => {
                  setMinAttendanceText(e.target.value);
                  setRequestedPage(1);
                }}
                placeholder="0 – 100"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={belowThresholdOnly}
                  onChange={(e) => {
                    setBelowThresholdOnly(e.target.checked);
                    setRequestedPage(1);
                  }}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-700"
                />
                Below threshold only (&lt; {config.minAttendanceThreshold.toFixed(1)}%)
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
                Page size
                <input
                  type="number"
                  value={pageSizeInput}
                  onChange={(e) => {
                    setPageSizeInput(e.target.value);
                    setRequestedPage(1);
                  }}
                  aria-label="Page size"
                  className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
                />
              </label>

              {isPageSizeClamped && queryOutcome.page && (
                <span className="text-xs text-amber-700">
                  Clamped to {queryOutcome.page.pageSize} (allowed 1–{config.maxPageSize})
                </span>
              )}

              {controlCharsStripped && (
                <span className="text-xs text-slate-600">
                  Sanitized query: <code className="font-mono text-slate-900">"{sanitizedPreview}"</code>
                </span>
              )}
            </div>

            <div className="flex items-center gap-4">
              {queryOutcome.page && (
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {queryOutcome.page.totalItems.toLocaleString()} matches · {queryOutcome.elapsedMs?.toFixed(2)} ms
                </span>
              )}
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          {queryOutcome.error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              <span className="font-medium">ValidationException:</span> {queryOutcome.error}
            </div>
          )}
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-5 py-3">Student ID</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3 text-right">Attended</th>
                <th className="px-4 py-3 text-right">Percentage</th>
                <th className="px-5 py-3 text-right">Standing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {queryOutcome.page && queryOutcome.page.items.length > 0 ? (
                queryOutcome.page.items.map((record) => {
                  const standing = statusForPercent(record.attendancePercent);
                  return (
                    <tr key={record.studentId} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-mono text-xs font-medium text-slate-900">
                        {record.studentId}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800">
                        {record.studentName}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {record.department}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {record.classesAttended} / {record.totalClasses}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-900 tabular-nums">
                        {record.attendancePercent.toFixed(2)}%
                      </td>
                      <td className={`px-5 py-2.5 text-right text-xs font-medium ${standing.className}`}>
                        {standing.label}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-slate-500">
                    {queryOutcome.error
                      ? "Adjust invalid query input to view attendance records."
                      : "No records matched your current filters."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {queryOutcome.page && (
          <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-slate-600 tabular-nums">
              Page <span className="font-mono font-medium text-slate-900">{queryOutcome.page.page}</span> of{" "}
              <span className="font-mono font-medium text-slate-900">{queryOutcome.page.totalPages.toLocaleString()}</span>
              <span className="mx-2 text-slate-300">·</span>
              Showing <span className="font-mono">{queryOutcome.page.items.length}</span> rows (pageSize {queryOutcome.page.pageSize})
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRequestedPage(Math.max(1, queryOutcome.page!.page - 1))}
                disabled={queryOutcome.page.page <= 1}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                onClick={() =>
                  setRequestedPage(
                    Math.min(queryOutcome.page!.totalPages, queryOutcome.page!.page + 1)
                  )
                }
                disabled={queryOutcome.page.page >= queryOutcome.page.totalPages}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
