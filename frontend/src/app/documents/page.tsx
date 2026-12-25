
"use client";

import { useEffect, useState } from "react";
import {
  FileText,
  RefreshCw,
  Search,
  Database,
  Layers,
  CheckCircle,
  AlertCircle,
  Upload,
  Loader2,
} from "lucide-react";

const API_URL = "http://127.0.0.1:8000";

type Document = {
  filename: string;
  pages_processed: number;
  chunks_created: number;
  status: string;
};

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState(false);

  // Fetch indexed documents
  async function fetchDocuments() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/api/documents`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not load documents.");
      }

      setDocuments(data.documents || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Backend connection failed."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchDocuments();
  }, []);

  // Upload and index PDF
  async function uploadDocument(file?: File) {
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setUploadSuccess(false);
      setUploadMessage("Please select a valid PDF file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setUploadSuccess(false);
      setUploadMessage("File size must be below 10 MB.");
      return;
    }

    setUploading(true);
    setUploadMessage("");
    setUploadSuccess(false);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(`${API_URL}/api/upload-report`, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "PDF upload failed.");
      }

      setUploadSuccess(true);
      setUploadMessage(
        `Successfully indexed ${data.original_filename}. ${data.pages_processed} pages processed and ${data.chunks_created} chunks created.`
      );

      await fetchDocuments();

    } catch (err) {
      setUploadSuccess(false);
      setUploadMessage(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setUploading(false);
    }
  }

  // Search documents
  const filteredDocuments = documents.filter((doc) =>
    doc.filename.toLowerCase().includes(search.toLowerCase())
  );

  // Statistics
  const totalChunks = documents.reduce(
    (total, doc) => total + doc.chunks_created,
    0
  );

  const totalPages = documents.reduce(
    (total, doc) => total + doc.pages_processed,
    0
  );

  return (
    <div className="min-h-screen bg-[#f7f9fc] p-4 text-slate-800 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-7">

        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600">
              <Database size={17} />
              Knowledge Management
            </div>

            <h1 className="text-3xl font-bold text-slate-900">
              Document Library
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Manage and monitor documents indexed in your RAG knowledge base.
            </p>
          </div>

          <button
            onClick={fetchDocuments}
            disabled={loading || uploading}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              size={17}
              className={loading ? "animate-spin" : ""}
            />
            Refresh Documents
          </button>
        </div>

        {/* PDF Upload */}
        <div className="rounded-2xl border border-dashed border-indigo-300 bg-white p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="rounded-xl bg-indigo-50 p-4 text-indigo-600">
              <Upload size={28} />
            </div>

            <h2 className="mt-4 text-lg font-bold text-slate-900">
              Upload Medical Research PDF
            </h2>

            <p className="mt-2 max-w-lg text-sm text-slate-500">
              Upload research papers and medical documents to extract text,
              generate embeddings, and add them to your RAG knowledge base.
            </p>

            <label
              className={`mt-5 flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 ${
                uploading ? "cursor-not-allowed opacity-60" : ""
              }`}
            >
              {uploading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Processing PDF...
                </>
              ) : (
                <>
                  <Upload size={18} />
                  Choose PDF
                </>
              )}

              <input
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  uploadDocument(file);
                  e.currentTarget.value = "";
                }}
              />
            </label>

            <p className="mt-3 text-xs text-slate-400">
              PDF format only · Maximum file size 10 MB
            </p>

            {uploading && (
              <div className="mt-5 w-full max-w-md">
                <div className="flex items-center justify-center gap-2 text-sm font-medium text-indigo-600">
                  <Loader2 size={16} className="animate-spin" />
                  Extracting text and generating embeddings...
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-indigo-100">
                  <div className="h-full w-1/2 animate-pulse rounded-full bg-indigo-600" />
                </div>
              </div>
            )}

            {uploadMessage && (
              <div
                className={`mt-5 flex max-w-xl items-start gap-2 rounded-xl border p-4 text-left text-sm ${
                  uploadSuccess
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {uploadSuccess ? (
                  <CheckCircle size={18} className="mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle size={18} className="mt-0.5 shrink-0" />
                )}
                {uploadMessage}
              </div>
            )}
          </div>
        </div>

        {/* Statistics */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            {
              label: "Total Documents",
              value: documents.length,
              icon: FileText,
            },
            {
              label: "Pages Indexed",
              value: totalPages,
              icon: Layers,
            },
            {
              label: "Total Text Chunks",
              value: totalChunks,
              icon: Database,
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">{item.label}</p>
                <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
                  <item.icon size={20} />
                </div>
              </div>

              <h2 className="mt-4 text-3xl font-bold text-slate-900">
                {loading ? "..." : item.value}
              </h2>
            </div>
          ))}
        </div>

        {/* Document List */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-bold text-slate-900">
                Indexed Documents
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Documents available for AI retrieval
              </p>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3">
              <Search size={16} className="text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search documents..."
                className="w-full py-2 text-sm outline-none sm:w-52"
              />
            </div>
          </div>

          {error && (
            <div className="m-5 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={18} />
              {error}
            </div>
          )}

          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Loading document library...
            </div>
          ) : filteredDocuments.length === 0 ? (
            <div className="p-12 text-center">
              <FileText
                size={35}
                className="mx-auto text-slate-300"
              />

              <h3 className="mt-4 font-semibold text-slate-700">
                No documents found
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                Upload a PDF above to add it to your knowledge base.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredDocuments.map((doc) => (
                <div
                  key={doc.filename}
                  className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="rounded-xl bg-red-50 p-3 text-red-600">
                      <FileText size={23} />
                    </div>

                    <div className="min-w-0">
                      <h3 className="break-all text-sm font-semibold text-slate-800">
                        {doc.filename}
                      </h3>

                      <p className="mt-1 text-xs text-slate-500">
                        {doc.pages_processed} pages · {doc.chunks_created} chunks
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:self-center">
                    <CheckCircle size={14} />
                    {doc.status}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RAG Information */}
        <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
          <h3 className="text-sm font-semibold text-indigo-900">
            How your knowledge base works
          </h3>

          <p className="mt-1 text-xs leading-5 text-indigo-800">
            Uploaded PDFs are converted into text chunks, transformed into
            embeddings, and stored in FAISS. MediMind AI retrieves relevant
            chunks to answer questions using Ollama. This page displays
            indexed document metadata, not the original PDF contents.
          </p>
        </div>

      </div>
    </div>
  );
}
