
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  FileText,
  Upload,
  Search,
  X,
  Trash2,
  Eye,
  BrainCircuit,
  Download,
  FileCheck,
  Clock,
  AlertCircle,
  Sparkles,
  Activity,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

const API_URL = "http://127.0.0.1:8000";

type AnalysisResult = {
  test_name?: string;
  name?: string;
  actual_value?: string | number;
  value?: string | number;
  unit?: string;
  reference_range?: string;
  reference?: string;
  status?: string;
  explanation?: string;
  source_page?: string;
};

type ReportAnalysis = {
  report_overview?: string;
  overview?: string;
  results?: AnalysisResult[];
  missing_information?: string[];
  important_notes?: string[];
  total_results?: number;
  model?: string;
};

type Report = {
  id: string;
  name: string;
  patient: string;
  category: string;
  date: string;
  status: "Analyzed" | "Processing" | "Pending";
  summary: string;
  fileName: string;
  fileUrl?: string;
  analysis?: ReportAnalysis;
  pagesProcessed?: number;
};

type Patient = {
  id: string;
  name: string;
  age?: number;
  gender?: string;
};

type SavedReport = {
  id: string;
  filename: string;
  pages_processed: number;
  created_at: string;
  patient_id?: string | null;
  category?: string | null;
};

type SavedReportDetail = SavedReport & {
  analysis: ReportAnalysis;
};

function formatDate(date: string) {
  if (!date) return "Unknown date";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return date;

  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function mapSavedReport(report: SavedReport): Report {
  return {
    id: report.id,
    name: report.filename.replace(/\.[^/.]+$/, ""),
    patient: report.patient_id || "Not linked",
    category: report.category || "Medical Report",
    date: formatDate(report.created_at),
    status: "Analyzed",
    summary: "Open this report to load its saved AI analysis.",
    fileName: report.filename,
    pagesProcessed: report.pages_processed,
  };
}

export default function ReportsPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const deletedReportIds = useRef(new Set<string>());
  const deletingIds = useRef(new Set<string>());
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");

  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);

  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientsLoading, setPatientsLoading] = useState(true);
  const [patientId, setPatientId] = useState("");
  const [category, setCategory] = useState("Laboratory");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");

  // =======================================================
  // LOAD PATIENTS FOR REPORT LINKING
  // =======================================================

  const loadPatients = useCallback(async () => {
    setPatientsLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/patients`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load patients.");
      }

      const patientList: Patient[] = data.patients || [];
      setPatients(patientList);
      setPatientId((current) =>
        current && patientList.some((item) => item.id === current)
          ? current
          : ""
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load patients."
      );
    } finally {
      setPatientsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  const patientNameById = useMemo(() => {
    return new Map(patients.map((item) => [item.id, item.name]));
  }, [patients]);

  // =======================================================
  // LOAD SAVED REPORT HISTORY
  // =======================================================

  const loadReportHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");

    try {
      const response = await fetch(
        `${API_URL}/api/medical-reports`, { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Could not load report history."
        );
      }

      const savedReports: SavedReport[] = (data.reports || []).filter(
        (report: SavedReport) => !deletedReportIds.current.has(report.id)
      );

      setReports((previousReports) => {
        const localReports = previousReports.filter(
          (report) => report.fileUrl
        );

        const mappedReports = savedReports.map((saved) => {
          const existing = localReports.find(
            (local) => local.id === saved.id
          );

          if (existing) {
            return {
              ...mapSavedReport(saved),
              ...existing,
              id: saved.id,
              date: formatDate(saved.created_at),
              fileName: saved.filename,
              pagesProcessed: saved.pages_processed,
            };
          }

          return mapSavedReport(saved);
        }).map((report) => ({
          ...report,
          patient: report.patient === "Not linked"
            ? "Not linked"
            : patientNameById.get(report.patient) || report.patient,
        }));

        return mappedReports;
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to load report history.";

      setHistoryError(
        `${message} Check that your backend is running at ${API_URL}.`
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [patientNameById]);

  useEffect(() => {
    loadReportHistory();
  }, [loadReportHistory]);

  // =======================================================
  // SEARCH AND FILTER
  // =======================================================

  const filteredReports = useMemo(() => {
    return reports.filter((report) => {
      const matchesSearch =
        report.name.toLowerCase().includes(search.toLowerCase()) ||
        report.patient.toLowerCase().includes(search.toLowerCase()) ||
        report.fileName.toLowerCase().includes(search.toLowerCase());

      const matchesFilter =
        filter === "All" || report.status === filter;

      return matchesSearch && matchesFilter;
    });
  }, [reports, search, filter]);

  // =======================================================
  // DASHBOARD STATS
  // =======================================================

  const stats = [
    {
      label: "Total Reports",
      value: reports.length,
      icon: FileText,
    },
    {
      label: "Analyzed",
      value: reports.filter((r) => r.status === "Analyzed").length,
      icon: FileCheck,
    },
    {
      label: "Processing",
      value: reports.filter((r) => r.status === "Processing").length,
      icon: Clock,
    },
    {
      label: "Pending Review",
      value: reports.filter((r) => r.status === "Pending").length,
      icon: AlertCircle,
    },
  ];

  // =======================================================
  // RESULT HELPERS
  // =======================================================

  const getResultRawValue = (result: AnalysisResult) => {
    const value = result.actual_value ?? result.value;

    if (value === undefined || value === null) return "";

    return String(value).trim();
  };

  const getResultValue = (result: AnalysisResult) => {
    const value = getResultRawValue(result);
    const unit = result.unit?.trim();

    if (!value || value.toLowerCase() === "not mentioned") {
      return "Not extracted";
    }

    if (!unit || unit.toLowerCase() === "not mentioned" ||
        unit.toLowerCase() === "none") {
      return value;
    }

    if (value.toLowerCase().endsWith(unit.toLowerCase())) {
      return value;
    }

    return `${value} ${unit}`;
  };

  const getResultName = (result: AnalysisResult) =>
    result.test_name || result.name || "Unnamed test";

  const getResultReference = (result: AnalysisResult) =>
    result.reference_range || result.reference || "Not provided";

  const buildReportOverview = (analysis: ReportAnalysis) => {
    const backendOverview =
      analysis.report_overview || analysis.overview || "";

    const isPlaceholder =
      !backendOverview.trim() ||
      /^(short report overview|no overview available\.?|analysis completed\.?)$/i.test(
        backendOverview.trim()
      );

    if (!isPlaceholder) return backendOverview;

    const results = analysis.results || [];

    if (results.length === 0) {
      return "The report was processed, but no structured test results were extracted. Please review the original PDF with a qualified healthcare professional.";
    }

    const above = results.filter((r) =>
      (r.status || "").toLowerCase().includes("above")
    ).length;

    const below = results.filter((r) =>
      (r.status || "").toLowerCase().includes("below")
    ).length;

    const within = results.filter((r) =>
      (r.status || "").toLowerCase().includes("within")
    ).length;

    const undetermined = results.length - above - below - within;

    const parts = [
      `${results.length} test results extracted from the uploaded report.`,
    ];

    if (above) parts.push(`${above} result(s) above the stated reference range.`);
    if (below) parts.push(`${below} result(s) below the stated reference range.`);
    if (within) parts.push(`${within} result(s) within the stated reference range.`);

    if (undetermined) {
      parts.push(
        `${undetermined} result(s) could not be classified because a supported reference range was unavailable.`
      );
    }

    return parts.join(" ");
  };

  // =======================================================
  // OPEN SAVED REPORT DETAILS
  // =======================================================

  const openReport = async (report: Report) => {
    setSelectedReport(report);

    // Newly uploaded reports already contain their analysis.
    if (report.analysis) return;

    setDetailLoading(true);

    try {
      const response = await fetch(
        `${API_URL}/api/medical-reports/${report.id}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Could not load report details."
        );
      }

      const saved: SavedReportDetail = data.report;

      const analysis = saved.analysis || {};

      const updatedReport: Report = {
        ...report,
        name: saved.filename.replace(/\.[^/.]+$/, ""),
        fileName: saved.filename,
        date: formatDate(saved.created_at),
        pagesProcessed: saved.pages_processed,
        analysis,
        summary: buildReportOverview(analysis),
        status: "Analyzed",
      };

      setReports((previous) =>
        previous.map((item) =>
          item.id === report.id ? updatedReport : item
        )
      );

      setSelectedReport(updatedReport);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Could not load report details.";

      setError(message);
    } finally {
      setDetailLoading(false);
    }
  };

  // =======================================================
  // UPLOAD AND ANALYZE REPORT
  // =======================================================

  const uploadReport = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();

    if (!selectedFile || !patientId) return;

    if (
      selectedFile.type !== "application/pdf" &&
      !selectedFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please select a valid PDF file.");
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("Please select a PDF smaller than 10 MB.");
      return;
    }

    setIsUploading(true);
    setError("");

    const formData = new FormData();
    formData.append("file", selectedFile);

    let fileUrl: string | undefined;

    try {
      // Step 1: Upload and index the PDF.
      const uploadResponse = await fetch(
        `${API_URL}/api/upload-report`,
        {
          method: "POST",
          body: formData,
        }
      );

      const uploadData = await uploadResponse.json();

      if (!uploadResponse.ok) {
        throw new Error(
          uploadData.detail || "Could not upload the report."
        );
      }

      // Step 2: Analyze the PDF and save analysis in Supabase.
      const analysisFormData = new FormData();
      analysisFormData.append("file", selectedFile);
      analysisFormData.append("patient_id", patientId);
      analysisFormData.append("category", category);

      const analysisResponse = await fetch(
        `${API_URL}/api/analyze-report`,
        {
          method: "POST",
          body: analysisFormData,
        }
      );

      const analysisData = await analysisResponse.json();

      if (!analysisResponse.ok) {
        throw new Error(
          analysisData.detail ||
          "The report was uploaded, but analysis failed."
        );
      }

      if (!analysisData.report_id || !analysisData.saved_to_database) {
        throw new Error(
          "Analysis completed, but database saving was not confirmed."
        );
      }

      const analysis: ReportAnalysis = analysisData.analysis || {};

      const overview = buildReportOverview(analysis);

      fileUrl = URL.createObjectURL(selectedFile);

      const newReport: Report = {
        id: analysisData.report_id,
        name: selectedFile.name.replace(/\.[^/.]+$/, ""),
        patient: patientNameById.get(patientId) || "Selected patient",
        category,
        date: formatDate(
          analysisData.created_at || new Date().toISOString()
        ),
        status: "Analyzed",
        summary: overview,
        fileName: selectedFile.name,
        fileUrl,
        analysis,
        pagesProcessed: analysisData.pages_processed,
      };

      setReports((previous) => [
        newReport,
        ...previous.filter((r) => r.id !== newReport.id),
      ]);

      setSelectedReport(newReport);

      setSelectedFile(null);
      setPatientId("");
      setCategory("Laboratory");
      setUploadOpen(false);

      // Refresh from the actual database.
      await loadReportHistory();
    } catch (err) {
      if (fileUrl) URL.revokeObjectURL(fileUrl);

      const message =
        err instanceof Error
          ? err.message
          : "Something went wrong.";

      setError(
        `${message} Check that your backend is running at ${API_URL}.`
      );
    } finally {
      setIsUploading(false);
    }
  };

  // =======================================================
  // REMOVE REPORT FROM CURRENT VIEW
  // =======================================================

  const deleteReport = async (id: string) => {
    if (deletingIds.current.has(id)) return;
    if (!window.confirm("Permanently delete this report and its saved PDF?")) return;
    deletingIds.current.add(id);
    setHistoryError("");
    try {
      const { data: { session }, error: authError } = await supabase.auth.getSession();
      if (authError || !session) throw new Error("Please sign in to delete reports.");
      const response = await fetch(`${API_URL}/api/medical-reports/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.detail || "Could not delete report.");
      deletedReportIds.current.add(id);
      const report = reports.find((r) => r.id === id);
      if (report?.fileUrl) URL.revokeObjectURL(report.fileUrl);
      setReports((previous) => previous.filter((r) => r.id !== id));
      setSelectedReport((previous) => previous?.id === id ? null : previous);
      if (!data.storage_removed) setHistoryError("Report deleted, but stored PDF cleanup failed. Contact the administrator.");
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Could not delete report.");
    } finally {
      deletingIds.current.delete(id);
    }
  };

  // =======================================================
  // STYLES
  // =======================================================

  const statusStyle = (status: Report["status"]) => {
    if (status === "Analyzed") {
      return "bg-emerald-50 text-emerald-700";
    }

    if (status === "Processing") {
      return "bg-blue-50 text-blue-700";
    }

    return "bg-amber-50 text-amber-700";
  };

  const getResultStyle = (status?: string) => {
    const normalized = (status || "").toLowerCase();

    if (
      normalized.includes("above") ||
      normalized.includes("below") ||
      normalized.includes("high") ||
      normalized.includes("low")
    ) {
      return "bg-amber-50 text-amber-700";
    }

    if (
      normalized.includes("within") ||
      normalized.includes("normal")
    ) {
      return "bg-emerald-50 text-emerald-700";
    }

    return "bg-slate-100 text-slate-600";
  };

  // =======================================================
  // PAGE UI
  // =======================================================

  return (
    <div className="min-h-screen bg-[#f7f9fc] p-5 text-slate-800 md:p-8">
      <div className="mx-auto max-w-[1500px] space-y-7">

        {/* PAGE HEADER */}

        <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-blue-600">
              Healthcare / Workspace
            </p>

            <h1 className="mt-1 text-3xl font-bold text-slate-900">
              Medical Reports
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Upload, organize and review patient medical reports.
            </p>
          </div>

          <button
            onClick={() => {
              setError("");
              setUploadOpen(true);
              loadPatients();
            }}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700"
          >
            <Upload size={18} />
            Upload Report
          </button>
        </section>

        {/* STATISTICS */}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => {
            const Icon = stat.icon;

            return (
              <div
                key={stat.label}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Icon size={21} />
                </div>

                <p className="mt-5 text-sm text-slate-500">
                  {stat.label}
                </p>

                <h2 className="mt-1 text-3xl font-bold text-slate-900">
                  {stat.value}
                </h2>
              </div>
            );
          })}
        </section>

        {/* REPORT LIBRARY */}

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 md:flex-row md:items-center">
            <div>
              <h2 className="font-bold text-slate-900">
                Report Library
              </h2>

              <p className="mt-1 text-xs text-slate-400">
                Saved patient reports and analysis status
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                <Search size={17} className="text-slate-400" />

                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search reports..."
                  className="w-full text-sm outline-none sm:w-48"
                />
              </div>

              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
              >
                <option>All</option>
                <option>Analyzed</option>
                <option>Processing</option>
                <option>Pending</option>
              </select>

              <button
                onClick={loadReportHistory}
                disabled={historyLoading}
                title="Refresh report history"
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw
                  size={16}
                  className={historyLoading ? "animate-spin" : ""}
                />
                Refresh
              </button>
            </div>
          </div>

          {historyError && (
            <div className="m-5 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <p>{historyError}</p>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left">
              <thead>
                <tr className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-4">Report</th>
                  <th className="px-5 py-4">Patient</th>
                  <th className="px-5 py-4">Category</th>
                  <th className="px-5 py-4">Upload Date</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredReports.map((report) => (
                  <tr
                    key={report.id}
                    className="border-t border-slate-100 hover:bg-slate-50/70"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                          <FileText size={20} />
                        </div>

                        <div>
                          <p className="text-sm font-semibold">
                            {report.name}
                          </p>

                          <p className="text-xs text-slate-400">
                            {report.fileName}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4 text-sm text-slate-600">
                      {report.patient}
                    </td>

                    <td className="px-5 py-4 text-sm text-slate-600">
                      {report.category}
                    </td>

                    <td className="px-5 py-4 text-sm text-slate-500">
                      {report.date}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(
                          report.status
                        )}`}
                      >
                        {report.status}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openReport(report)}
                          title="View report"
                          className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                        >
                          <Eye size={17} />
                        </button>

                        {report.fileUrl && (
                          <a
                            href={report.fileUrl}
                            download={report.fileName}
                            title="Download report"
                            className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                          >
                            <Download size={17} />
                          </a>
                        )}

                        <button
                          onClick={() => deleteReport(report.id)}
                          title="Remove from current view"
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {historyLoading && reports.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-12 text-center text-sm text-slate-400"
                    >
                      <Loader2
                        size={20}
                        className="mx-auto mb-2 animate-spin"
                      />
                      Loading saved reports...
                    </td>
                  </tr>
                )}

                {!historyLoading && filteredReports.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-12 text-center text-sm text-slate-400"
                    >
                      No reports found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* AI REPORT INTELLIGENCE */}

        <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-700 p-6 text-white">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-blue-100">
                <BrainCircuit size={21} />

                <span className="text-xs font-bold uppercase tracking-widest">
                  AI Report Intelligence
                </span>
              </div>

              <h2 className="mt-3 text-2xl font-bold">
                Understand medical reports faster
              </h2>

              <p className="mt-2 text-sm leading-6 text-blue-100">
                Upload a PDF to extract test values, compare them with
                the reference ranges stated in the report, and generate
                an AI-assisted summary for review.
              </p>
            </div>

            <div className="flex h-20 w-20 shrink-0 items-center justify-center self-center rounded-full border border-white/20 bg-white/10">
              <Sparkles size={38} />
            </div>
          </div>
        </section>

        {/* PROCESSING PIPELINE */}

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-3">
            <Activity className="text-blue-600" size={22} />

            <div>
              <h3 className="font-bold">
                Report Processing Pipeline
              </h3>

              <p className="text-xs text-slate-400">
                Connected to the MediMind AI backend
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              ["01", "Upload document", "Send the PDF to the backend."],
              ["02", "Extract information", "Extract test values and reference ranges."],
              ["03", "AI analysis", "Generate an overview and structured results."],
            ].map(([number, title, description]) => (
              <div
                key={number}
                className="rounded-xl bg-slate-50 p-4"
              >
                <p className="text-xs font-bold text-blue-600">
                  {number}
                </p>

                <h4 className="mt-2 text-sm font-bold">
                  {title}
                </h4>

                <p className="mt-1 text-xs leading-5 text-slate-500">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* ===================================================
          UPLOAD MODAL
      =================================================== */}

      {uploadOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
          <div className="my-8 w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h2 className="text-lg font-bold">
                  Upload Medical Report
                </h2>

                <p className="mt-1 text-xs text-slate-400">
                  Upload a PDF for AI-assisted analysis.
                </p>
              </div>

              <button
                onClick={() => {
                  if (!isUploading) {
                    setUploadOpen(false);
                    setError("");
                  }
                }}
                disabled={isUploading}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-40"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={uploadReport} className="space-y-4 p-5">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Patient Name
                </label>

                <select
                  required
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  disabled={patientsLoading || patients.length === 0 || isUploading}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500 disabled:bg-slate-50"
                >
                  <option value="">
                    {patientsLoading
                      ? "Loading patients..."
                      : patients.length === 0
                        ? "No patients found — add a patient first"
                        : "Select a patient"}
                  </option>
                  {patients.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                {!patientsLoading && patients.length === 0 && (
                  <p className="mt-2 text-xs text-amber-600">
                    Add a patient from the Patients page before uploading a linked report.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Report Category
                </label>

                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none"
                >
                  <option>Laboratory</option>
                  <option>Blood Test</option>
                  <option>Radiology</option>
                  <option>Cardiology</option>
                  <option>Prescription</option>
                  <option>Other</option>
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Select PDF Report
                </label>

                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center hover:border-blue-400">
                  <Upload size={27} className="text-blue-600" />

                  <span className="mt-3 text-sm font-semibold text-slate-700">
                    {selectedFile
                      ? selectedFile.name
                      : "Choose a PDF file"}
                  </span>

                  <span className="mt-1 text-xs text-slate-400">
                    PDF files only, maximum 10 MB
                  </span>

                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    disabled={isUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;

                      if (file && file.size > 10 * 1024 * 1024) {
                        setError(
                          "Please select a PDF smaller than 10 MB."
                        );
                        e.target.value = "";
                        setSelectedFile(null);
                        return;
                      }

                      setError("");
                      setSelectedFile(file);
                    }}
                  />
                </label>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                  <AlertCircle
                    size={18}
                    className="mt-0.5 shrink-0"
                  />
                  <p>{error}</p>
                </div>
              )}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => {
                    setUploadOpen(false);
                    setError("");
                  }}
                  className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={
                    !selectedFile ||
                    !patientId ||
                    patientsLoading ||
                    isUploading
                  }
                  className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isUploading ? (
                    <>
                      <Loader2
                        size={16}
                        className="animate-spin"
                      />
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <Upload size={16} />
                      Upload & Analyze
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================
          REPORT DETAILS MODAL
      =================================================== */}

      {selectedReport && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
          <div className="my-8 w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h2 className="font-bold">
                  {selectedReport.name}
                </h2>

                <p className="mt-1 text-xs text-slate-400">
                  {selectedReport.patient} · {selectedReport.date}
                </p>
              </div>

              <button
                onClick={() => setSelectedReport(null)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            <div className="max-h-[75vh] space-y-5 overflow-y-auto p-5">
              {detailLoading ? (
                <div className="py-16 text-center text-slate-500">
                  <Loader2
                    size={30}
                    className="mx-auto mb-3 animate-spin text-blue-600"
                  />

                  Loading saved report analysis...
                </div>
              ) : (
                <>
                  <div className="rounded-xl bg-blue-50 p-4">
                    <div className="flex items-center gap-2 text-blue-700">
                      <BrainCircuit size={19} />

                      <h3 className="text-sm font-bold">
                        AI Report Overview
                      </h3>
                    </div>

                    <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                      {selectedReport.summary}
                    </p>
                  </div>

                  {selectedReport.analysis?.results &&
                    selectedReport.analysis.results.length > 0 && (
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="font-bold text-slate-900">
                            Extracted Test Results
                          </h3>

                          <span className="text-xs text-slate-400">
                            {selectedReport.analysis.results.length} results
                          </span>
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full min-w-[600px] text-left">
                            <thead className="bg-slate-50 text-xs text-slate-500">
                              <tr>
                                <th className="px-4 py-3">Test</th>
                                <th className="px-4 py-3">Value</th>
                                <th className="px-4 py-3">
                                  Reference Range
                                </th>
                                <th className="px-4 py-3">Status</th>
                              </tr>
                            </thead>

                            <tbody>
                              {selectedReport.analysis.results.map(
                                (result, index) => (
                                  <tr
                                    key={`${getResultName(result)}-${index}`}
                                    className="border-t border-slate-100"
                                  >
                                    <td className="px-4 py-3 text-sm font-medium">
                                      {getResultName(result)}
                                    </td>

                                    <td className="px-4 py-3 text-sm text-slate-600">
                                      {getResultValue(result)}
                                    </td>

                                    <td className="px-4 py-3 text-sm text-slate-600">
                                      {getResultReference(result)}
                                    </td>

                                    <td className="px-4 py-3">
                                      <span
                                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${getResultStyle(
                                          result.status
                                        )}`}
                                      >
                                        {result.status || "Not determined"}
                                      </span>
                                    </td>
                                  </tr>
                                )
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                  {selectedReport.analysis?.results?.some(
                    (result) => result.explanation
                  ) && (
                    <div>
                      <h3 className="mb-3 font-bold text-slate-900">
                        Result Explanations
                      </h3>

                      <div className="space-y-3">
                        {selectedReport.analysis.results.map(
                          (result, index) =>
                            result.explanation ? (
                              <div
                                key={`${getResultName(result)}-explanation-${index}`}
                                className="rounded-xl border border-slate-200 p-4"
                              >
                                <h4 className="text-sm font-semibold text-slate-800">
                                  {getResultName(result)}
                                </h4>

                                <p className="mt-2 text-sm leading-6 text-slate-600">
                                  {result.explanation}
                                </p>
                              </div>
                            ) : null
                        )}
                      </div>
                    </div>
                  )}

                  {selectedReport.analysis?.missing_information &&
                    selectedReport.analysis.missing_information.length > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                        <div className="flex items-center gap-2 text-amber-800">
                          <AlertTriangle size={18} />

                          <h3 className="text-sm font-bold">
                            Missing Information
                          </h3>
                        </div>

                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
                          {selectedReport.analysis.missing_information.map(
                            (item, index) => (
                              <li key={index}>{item}</li>
                            )
                          )}
                        </ul>
                      </div>
                    )}

                  {selectedReport.analysis?.important_notes &&
                    selectedReport.analysis.important_notes.length > 0 && (
                      <div className="rounded-xl border border-slate-200 p-4">
                        <h3 className="text-sm font-bold text-slate-800">
                          Important Notes
                        </h3>

                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">
                          {selectedReport.analysis.important_notes.map(
                            (note, index) => (
                              <li key={index}>{note}</li>
                            )
                          )}
                        </ul>
                      </div>
                    )}

                  {!selectedReport.analysis && (
                    <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                      No structured AI analysis is available.
                    </div>
                  )}

                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-800">
                    <AlertTriangle
                      size={17}
                      className="mt-0.5 shrink-0"
                    />

                    <p>
                      Experimental AI-assisted information only.
                      Reference ranges are taken from the uploaded report
                      where available. This analysis is not a diagnosis
                      or treatment recommendation. Always have results
                      reviewed by a qualified healthcare professional.
                    </p>
                  </div>

                  {selectedReport.fileUrl && (
                    <a
                      href={selectedReport.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600"
                    >
                      <Eye size={16} />
                      Open uploaded PDF
                    </a>
                  )}

                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <CheckCircle2 size={15} />

                    Analysis model:{" "}
                    {selectedReport.analysis?.model || "Not available"}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
