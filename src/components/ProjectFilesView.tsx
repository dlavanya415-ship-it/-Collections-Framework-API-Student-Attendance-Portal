import { useMemo, useState } from "react";
import { Copy, Check, Download, FileCode2 } from "lucide-react";
import { PROJECT_FILES, ProjectFileEntry } from "../data/projectBundle";

export function ProjectFilesView() {
  const [selectedPath, setSelectedPath] = useState(
    "src/main/java/edu/portal/attendance/repository/AttendanceRepository.java"
  );
  const [filterText, setFilterText] = useState("");
  const [copied, setCopied] = useState(false);

  const filteredFiles = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return PROJECT_FILES;
    return PROJECT_FILES.filter((f) => f.path.toLowerCase().includes(q));
  }, [filterText]);

  const activeFile: ProjectFileEntry =
    PROJECT_FILES.find((f) => f.path === selectedPath) ?? PROJECT_FILES[0];

  const lines = useMemo(() => activeFile.content.split("\n"), [activeFile]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted iframes.
    }
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([activeFile.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile.path.split("/").pop() ?? "file.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const shortDisplayName = (fullPath: string) => {
    const parts = fullPath.split("/");
    const file = parts[parts.length - 1];
    if (fullPath.startsWith("src/main/java/edu/portal/attendance/")) {
      return fullPath.replace("src/main/java/edu/portal/attendance/", "main/…/");
    }
    if (fullPath.startsWith("src/test/java/edu/portal/attendance/")) {
      return fullPath.replace("src/test/java/edu/portal/attendance/", "test/…/");
    }
    return fullPath || file;
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Java 21 Maven Project Files
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Browse, copy, or download all {PROJECT_FILES.length} source, configuration, test, CI, and script files committed directly to this workspace.
        </p>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-lg border border-slate-200 bg-white lg:grid-cols-[300px_1fr]">
        {/* File List Sidebar */}
        <div className="border-b border-slate-200 lg:border-b-0 lg:border-r">
          <div className="border-b border-slate-200 p-3">
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter files…"
              aria-label="Filter project files"
              className="w-full rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 lg:max-h-[620px]">
            {filteredFiles.map((file) => {
              const isActive = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors ${
                    isActive
                      ? "bg-blue-50 font-medium text-blue-800"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="font-mono truncate" title={file.path}>
                    {shortDisplayName(file.path)}
                  </span>
                </button>
              );
            })}
            {filteredFiles.length === 0 && (
              <div className="px-3 py-6 text-center text-xs text-slate-500">
                No files matched "{filterText}".
              </div>
            )}
          </div>
        </div>

        {/* Code Viewer */}
        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <div className="min-w-0">
              <div className="font-mono text-xs font-medium text-slate-900 truncate">
                {activeFile.path}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {lines.length} lines · {activeFile.content.length.toLocaleString()} bytes
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Save File
              </button>
            </div>
          </div>

          <div className="max-h-[620px] overflow-auto bg-slate-950 p-4 text-slate-100">
            <pre className="font-mono text-xs leading-5">
              {lines.map((line, index) => (
                <div key={index} className="flex">
                  <span className="mr-4 inline-block w-9 shrink-0 select-none text-right text-slate-500 tabular-nums">
                    {index + 1}
                  </span>
                  <span className="whitespace-pre">{line || " "}</span>
                </div>
              ))}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
