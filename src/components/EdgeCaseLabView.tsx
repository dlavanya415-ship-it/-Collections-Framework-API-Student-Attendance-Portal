import { useState } from "react";
import { Play, ShieldCheck, AlertCircle } from "lucide-react";
import {
  AttendanceConfig,
  BenchmarkSnapshot,
  InputValidator,
  MirrorTestOutcome,
  runMirrorTestSuite,
} from "../engine/attendanceMirror";

interface EdgeCaseLabViewProps {
  config: AttendanceConfig;
  benchmark: BenchmarkSnapshot;
}

export function EdgeCaseLabView({ config, benchmark }: EdgeCaseLabViewProps) {
  const [results, setResults] = useState<MirrorTestOutcome[]>(() =>
    runMirrorTestSuite(config, benchmark)
  );

  const [rawInput, setRawInput] = useState("\u0000  STU-\u00070042\n\t\u007F ");
  const [mode, setMode] = useState<"key" | "query">("key");
  const [reqPage, setReqPage] = useState("-5");
  const [reqSize, setReqSize] = useState("50000");

  const handleRunTests = () => {
    setResults(runMirrorTestSuite(config, benchmark));
  };

  const passedCount = results.filter((r) => r.passed).length;

  const sanitizeEval = (() => {
    try {
      const stripped = InputValidator.stripControlCharacters(rawInput);
      const validated =
        mode === "key"
          ? InputValidator.requireValidKey(rawInput, config.maxKeyLength, "studentId")
          : InputValidator.validateOptionalQuery(rawInput, config.maxQueryLength);
      return { ok: true, stripped, validated, error: null as string | null };
    } catch (err) {
      return {
        ok: false,
        stripped: InputValidator.stripControlCharacters(rawInput),
        validated: null as string | null,
        error: err instanceof Error ? err.message : "Validation error",
      };
    }
  })();

  const clampedSize = InputValidator.clampPageSize(
    Number(reqSize),
    config.defaultPageSize,
    config.maxPageSize
  );
  const sampleTotalPages = Math.ceil(config.datasetSize / clampedSize);
  const clampedPage = InputValidator.clampPage(Number(reqPage), sampleTotalPages);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Edge-Case & Hygiene Lab
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Executes the TypeScript mirror of <code className="font-mono text-xs text-slate-800">AttendanceRepositoryTest.java</code> in real time · {passedCount}/{results.length} checks passing.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunTests}
          className="inline-flex items-center gap-2 self-start rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <Play className="h-4 w-4" />
          Re-run Suite
        </button>
      </div>

      {/* Test Results Table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Mirror Verification Suite (8 Test Groups)
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            Total {results.reduce((s, r) => s + r.elapsedMs, 0).toFixed(2)} ms
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {results.map((tc) => (
            <div
              key={tc.junitEquivalent}
              className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {tc.passed ? (
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
                  )}
                  <span className="text-sm font-medium text-slate-900">{tc.name}</span>
                </div>
                <div className="mt-1 pl-6 text-xs text-slate-600">
                  <code className="font-mono text-slate-500">{tc.junitEquivalent}</code>
                  <span className="mx-2 text-slate-300">·</span>
                  {tc.detail}
                </div>
              </div>
              <div className="flex items-center gap-4 pl-6 sm:pl-0 shrink-0">
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {tc.elapsedMs.toFixed(2)} ms
                </span>
                <span
                  className={`text-xs font-semibold ${
                    tc.passed ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {tc.passed ? "Passed" : "Failed"}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Input Hygiene & Pagination Clamp Tester */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              ASCII Control-Character & Length Sanitizer
            </h2>
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setMode("key")}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  mode === "key" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Key (&le;{config.maxKeyLength})
              </button>
              <button
                type="button"
                onClick={() => setMode("query")}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  mode === "query" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Query (&le;{config.maxQueryLength})
              </button>
            </div>
          </div>

          <textarea
            rows={3}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            aria-label="Raw input payload"
            className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setRawInput("\u0000  STU-\u00070042\n\t\u007F ")}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Inject Control Chars
            </button>
            <button
              type="button"
              onClick={() => setRawInput("X".repeat(config.maxKeyLength + 5))}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Oversized Key
            </button>
            <button
              type="button"
              onClick={() => setRawInput("q".repeat(config.maxQueryLength + 10))}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Oversized Query
            </button>
            <button
              type="button"
              onClick={() => setRawInput("\u0000".repeat(config.maxQueryLength * 2 + 4))}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Padded Null Payload
            </button>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5 font-mono">
            <div className="text-slate-600">
              raw.length = <span className="text-slate-900">{rawInput.length}</span> · stripped.length = <span className="text-slate-900">{sanitizeEval.stripped.length}</span>
            </div>
            {sanitizeEval.ok ? (
              <div className="text-emerald-700">
                ACCEPTED -&gt; "{sanitizeEval.validated}"
              </div>
            ) : (
              <div className="text-red-700">
                REJECTED -&gt; ValidationException: {sanitizeEval.error}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Pagination Clamping Simulator
          </h2>
          <p className="text-xs text-slate-600">
            Matches <code className="font-mono">InputValidator.clampPageSize</code> and <code className="font-mono">clampPage</code> for {config.datasetSize.toLocaleString()} records (default {config.defaultPageSize}, max {config.maxPageSize}).
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="clamp-page" className="block text-xs font-medium text-slate-600 mb-1">
                Requested page
              </label>
              <input
                id="clamp-page"
                type="number"
                value={reqPage}
                onChange={(e) => setReqPage(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="clamp-size" className="block text-xs font-medium text-slate-600 mb-1">
                Requested pageSize
              </label>
              <input
                id="clamp-size"
                type="number"
                value={reqSize}
                onChange={(e) => setReqSize(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setReqPage("-5");
                setReqSize("0");
              }}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Try Low (-5, 0)
            </button>
            <button
              type="button"
              onClick={() => {
                setReqPage("9999");
                setReqSize("50000");
              }}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Try High (9999, 50000)
            </button>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs space-y-1.5 text-slate-700 tabular-nums">
            <div>clampedPageSize = <span className="font-semibold text-slate-900">{clampedSize}</span></div>
            <div>totalPages      = <span className="font-semibold text-slate-900">{sampleTotalPages.toLocaleString()}</span></div>
            <div>clampedPage     = <span className="font-semibold text-slate-900">{clampedPage.toLocaleString()}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
