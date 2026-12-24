/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from "react";
import JSZip from "jszip";
import {
  BarChart3,
  BookOpen,
  Download,
  FileCode2,
  Menu,
  SearchCheck,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  AttendanceQueryService,
  AttendanceRepository,
  BenchmarkSnapshot,
  DEFAULT_CONFIG,
  buildBenchmarkSnapshot,
} from "./engine/attendanceMirror";
import { PROJECT_FILES } from "./data/projectBundle";
import { OverviewView } from "./components/OverviewView";
import { ExplorerView } from "./components/ExplorerView";
import { EdgeCaseLabView } from "./components/EdgeCaseLabView";
import { ProjectFilesView } from "./components/ProjectFilesView";
import { DesignNotesView } from "./components/DesignNotesView";

type TabId = "overview" | "explorer" | "lab" | "files" | "design";

const NAV_ITEMS: { id: TabId; label: string; icon: typeof BarChart3 }[] = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "explorer", label: "Record Explorer", icon: SearchCheck },
  { id: "lab", label: "Edge-Case Lab", icon: ShieldCheck },
  { id: "files", label: "Project Files", icon: FileCode2 },
  { id: "design", label: "Design Notes", icon: BookOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDepartment, setSelectedDepartment] = useState("ALL");
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  const service = useMemo(() => {
    const repo = new AttendanceRepository(DEFAULT_CONFIG.maxKeyLength);
    return new AttendanceQueryService(DEFAULT_CONFIG, repo);
  }, []);

  const [benchmark, setBenchmark] = useState<BenchmarkSnapshot | null>(null);

  useEffect(() => {
    // Yield once so initial shell paints cleanly before synchronous 50k seed.
    const id = requestAnimationFrame(() => {
      const snapshot = buildBenchmarkSnapshot(service);
      setBenchmark(snapshot);
    });
    return () => cancelAnimationFrame(id);
  }, [service]);

  const handleRerunBenchmark = () => {
    setIsBenchmarking(true);
    requestAnimationFrame(() => {
      const snapshot = buildBenchmarkSnapshot(service);
      setBenchmark(snapshot);
      setIsBenchmarking(false);
    });
  };

  const handleSelectDepartment = (dept: string) => {
    setSelectedDepartment(dept);
    setActiveTab("explorer");
  };

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      const zip = new JSZip();
      const root = zip.folder("student-attendance-portal");
      if (root) {
        for (const file of PROJECT_FILES) {
          root.file(
            file.path,
            file.content,
            file.executable ? { unixPermissions: "755" } : undefined
          );
        }
      }
      const blob = await zip.generateAsync({ type: "blob", platform: "UNIX" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "student-attendance-portal-java21.zip";
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsZipping(false);
    }
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const renderNav = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-1 px-3 py-4" aria-label="Portal sections">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.id === activeTab;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveTab(item.id);
              onNavigate?.();
            }}
            className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              active
                ? "bg-blue-50 text-blue-800"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-14 items-center border-b border-slate-200 px-5">
          <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Attendance Portal
          </span>
        </div>
        {renderNav()}
        <div className="mt-auto border-t border-slate-200 px-5 py-4 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-700">Java 21 · Maven</div>
          <div className="font-mono tabular-nums">
            {DEFAULT_CONFIG.datasetSize.toLocaleString()} records · {PROJECT_FILES.length} files
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 max-w-[80vw] flex-col bg-white border-r border-slate-200">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-base font-semibold text-slate-900">
                Attendance Portal
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNav(() => setMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">
              <span className="hidden text-slate-500 sm:inline">Student Attendance Portal</span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 truncate">{activeNav.label}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={isZipping}
            className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            {isZipping ? "Packaging…" : "Download ZIP"}
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {!benchmark && activeTab !== "files" && activeTab !== "design" ? (
            <div className="space-y-4">
              <div className="h-8 w-72 rounded bg-slate-200/70" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-32 rounded-lg border border-slate-200 bg-white p-4"
                  />
                ))}
              </div>
              <div className="h-64 rounded-lg border border-slate-200 bg-white" />
            </div>
          ) : (
            <>
              {activeTab === "overview" && benchmark && (
                <OverviewView
                  config={DEFAULT_CONFIG}
                  benchmark={benchmark}
                  isRunning={isBenchmarking}
                  onRerunBenchmark={handleRerunBenchmark}
                  onSelectDepartment={handleSelectDepartment}
                />
              )}
              {activeTab === "explorer" && benchmark && (
                <ExplorerView
                  key={selectedDepartment}
                  service={service}
                  initialDepartment={selectedDepartment}
                  onResetInitialDepartment={() => setSelectedDepartment("ALL")}
                />
              )}
              {activeTab === "lab" && benchmark && (
                <EdgeCaseLabView config={DEFAULT_CONFIG} benchmark={benchmark} />
              )}
              {activeTab === "files" && <ProjectFilesView />}
              {activeTab === "design" && <DesignNotesView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
