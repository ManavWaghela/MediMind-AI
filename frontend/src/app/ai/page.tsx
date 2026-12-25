
"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  Activity,
  BrainCircuit,
  CalendarDays,
  FileText,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
  Upload,
  ShieldCheck,
  Bot,
  User,
  Loader2,
  Search,
  BookOpen,
  CheckCircle2,
  Database,
  Info,
  HeartPulse,
  UserRound,
} from "lucide-react";

type Tab = "chat" | "summary" | "entities" | "speech" | "risk";
type RecordRow = Record<string, unknown>;
type AuthorizedContext = { patient_id: string; medical_reports: RecordRow[]; appointments: RecordRow[]; diabetes_assessments: RecordRow[]; chest_xray_assessments: RecordRow[]; notice?: string };
type AppointmentAgent = { appointment_mentioned: boolean; explicit_dates: string[]; explicit_times: string[]; explicit_follow_up: string[]; explicit_provider: string[]; explicit_location: string[] };
type AgentResult = {
  success: boolean;
  summary_agent: { reported_facts: string[]; stated_follow_up: string[] };
  clinical_nlp_agent: { symptoms: string[]; medications: string[]; conditions: string[] };
  notice?: string;
  patient_context_agent?: AuthorizedContext;
  appointment_agent?: AppointmentAgent;
};

const API_URL = "http://127.0.0.1:8000";

type ChatSource = {
  filename: string;
  page: number;
  relevance_score?: number;
};

type ChatMessage = {
  role: "assistant" | "user";
  text: string;
  sources?: ChatSource[];
  rag_used?: boolean;
};

type SummaryFileInfo = {
  filename: string;
  pages: number;
  indexed?: boolean;
  alreadyIndexed?: boolean;
};

type PatientOption = { id: string; name: string };
type DiabetesResult = { prediction: number; risk_probability: number; threshold: number; model: string; message: string };
type DiabetesField = { key: string; label: string; kind: "binary" | "number" | "select"; min?: number; max?: number; step?: number; options?: { value: number; label: string }[]; help: string };

const diabetesFields: DiabetesField[] = [
  { key: "HighBP", label: "High blood pressure", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "HighChol", label: "High cholesterol", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "CholCheck", label: "Cholesterol checked in past 5 years", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "BMI", label: "BMI", kind: "number", min: 10, max: 100, step: 0.1, help: "Body Mass Index value" },
  { key: "Smoker", label: "Smoked 100 cigarettes in lifetime", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "Stroke", label: "Ever had a stroke", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "HeartDiseaseorAttack", label: "Heart disease or heart attack", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "PhysActivity", label: "Physical activity in past 30 days", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "Fruits", label: "Consume fruit daily", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "Veggies", label: "Consume vegetables daily", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "HvyAlcoholConsump", label: "Heavy alcohol consumption", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "AnyHealthcare", label: "Any healthcare coverage", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "NoDocbcCost", label: "Could not see doctor due to cost", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "GenHlth", label: "General health (1 excellent – 5 poor)", kind: "number", min: 1, max: 5, step: 1, help: "CDC dataset code: 1 excellent, 5 poor" },
  { key: "MentHlth", label: "Poor mental health days", kind: "number", min: 0, max: 30, step: 1, help: "Number of days in last 30 days" },
  { key: "PhysHlth", label: "Poor physical health days", kind: "number", min: 0, max: 30, step: 1, help: "Number of days in last 30 days" },
  { key: "DiffWalk", label: "Difficulty walking or climbing stairs", kind: "binary", help: "0 = No, 1 = Yes" },
  { key: "Sex", label: "Sex (dataset code)", kind: "binary", help: "0 = Female, 1 = Male (CDC dataset coding)" },
  { key: "Age", label: "Age category (CDC code 1–13)", kind: "number", min: 1, max: 13, step: 1, help: "1 = 18–24, 2 = 25–29, ... 13 = 80+" },
  { key: "Education", label: "Education category (1–6)", kind: "number", min: 1, max: 6, step: 1, help: "CDC dataset education code" },
  { key: "Income", label: "Income category (1–8)", kind: "number", min: 1, max: 8, step: 1, help: "CDC US income code: 1 lowest, 8 highest" },
];

export default function AIIntelligencePage() {
  const [activeTab, setActiveTab] = useState<Tab>("chat");
  const [message, setMessage] = useState("");
  const [report, setReport] = useState("");
  const [summary, setSummary] = useState("");
  const [entities, setEntities] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [speechFile, setSpeechFile] = useState<File | null>(null);
  const [speechText, setSpeechText] = useState("");
  const [speechMeta, setSpeechMeta] = useState<{language: string; duration: number; model: string} | null>(null);
  const [speechBusy, setSpeechBusy] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentError, setAgentError] = useState("");
  const [agentResult, setAgentResult] = useState<AgentResult | null>(null);
  const [contextPatients, setContextPatients] = useState<PatientOption[]>([]);
  const [contextPatientId, setContextPatientId] = useState("");
  const [contextData, setContextData] = useState<AuthorizedContext | null>(null);
  const [contextBusy, setContextBusy] = useState(false);
  const [contextError, setContextError] = useState("");
  const contextRequest = useRef(0);
  const [contextRefresh, setContextRefresh] = useState(0);

  async function authHeaders() {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) throw new Error("Sign in again to access patient context.");
    return { Authorization: `Bearer ${data.session.access_token}` };
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const headers = await authHeaders();
        const response = await fetch(`${API_URL}/api/agent/patient-options`, { headers, cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.patients)) throw new Error(typeof data.detail === "string" ? data.detail : "Could not load authorized patients. Check the backend route and access policies.");
        if (active) setContextPatients(data.patients.filter((p: PatientOption) => typeof p.id === "string" && typeof p.name === "string"));
      } catch (err) {
        if (active) { setContextPatients([]); setContextError(err instanceof Error ? err.message : "Patient list unavailable."); }
      }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const request = ++contextRequest.current;
    setContextData(null);
    setContextError("");
    setAgentResult(null);
    if (!contextPatientId) { setContextBusy(false); return; }
    setContextBusy(true);
    async function load() {
      try {
        const headers = await authHeaders();
        const response = await fetch(`${API_URL}/api/agent/patient-context/${encodeURIComponent(contextPatientId)}`, { headers, cache: "no-store" });
        const data = await response.json();
        const keys = ["medical_reports", "appointments", "diabetes_assessments", "chest_xray_assessments"] as const;
        if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not load patient context.");
        if (data.patient_id !== contextPatientId || !keys.every(k => Array.isArray(data[k]))) throw new Error("Unexpected patient context response.");
        if (request === contextRequest.current) setContextData(data);
      } catch (err) {
        if (request === contextRequest.current) setContextError(err instanceof Error ? err.message : "Patient context unavailable.");
      } finally {
        if (request === contextRequest.current) setContextBusy(false);
      }
    }
    load();
    return () => { if (contextRequest.current === request) contextRequest.current++; };
  }, [contextPatientId, contextRefresh]);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingCancelled = useRef(false);

  useEffect(() => {
    recordingCancelled.current = false;
    return () => {
    recordingCancelled.current = true;
    if (recorderRef.current?.state !== "inactive") recorderRef.current?.stop();
    streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  async function runSpeechAgents() {
    const text = speechText.trim();
    if (!text || agentBusy || speechBusy || isRecording) return;
    if (text.length > 12000) { setAgentError("Maximum 12,000 characters."); return; }
    if (!contextPatientId || !contextData || contextData.patient_id !== contextPatientId) { setAgentError("Select an authorized patient and wait for records to load."); return; }
    const requestAtStart = contextRequest.current;
    const selectedPatient = contextPatientId;
    const transcript = text;
    setAgentBusy(true);
    setAgentError("");
    setAgentResult(null);
    try {
      // Agent 5 orchestrates the four existing agents on the backend.
      const response = await fetch(`${API_URL}/api/agent/coordinate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        cache: "no-store",
        body: JSON.stringify({ text: transcript, patient_id: selectedPatient }),
      });
      const data: {
        success?: boolean;
        detail?: string;
        notice?: string;
        workflow_coordinator?: {
          agents_completed: number;
          reported_facts: string[];
          clinical_entities: AgentResult["clinical_nlp_agent"];
          patient_context_agent: AuthorizedContext;
          stated_follow_up: string[];
          appointment_information: AppointmentAgent;
          review_items: string[];
        };
      } = await response.json();
      if (!response.ok || !data.success) throw new Error(typeof data.detail === "string" ? data.detail : "Workflow coordinator failed.");
      const result = data.workflow_coordinator;
      if (!result || !Array.isArray(result.reported_facts) || !result.clinical_entities || !result.patient_context_agent || result.patient_context_agent.patient_id !== selectedPatient || !["medical_reports", "appointments", "diabetes_assessments", "chest_xray_assessments"].every(k => Array.isArray(result.patient_context_agent[k as keyof AuthorizedContext])) || !Array.isArray(result.stated_follow_up) || !result.appointment_information || !Array.isArray(result.review_items)) throw new Error("Invalid coordinator response.");
      const appointment = result.appointment_information;
      const fields: (keyof Omit<AppointmentAgent, "appointment_mentioned">)[] = ["explicit_dates", "explicit_times", "explicit_follow_up", "explicit_provider", "explicit_location"];
      if (typeof appointment.appointment_mentioned !== "boolean" || !fields.every(key => Array.isArray(appointment[key]) && appointment[key].every(item => typeof item === "string"))) throw new Error("Invalid appointment agent response.");
      if (contextRequest.current !== requestAtStart) return;
      setAgentResult({
        success: true,
        summary_agent: { reported_facts: result.reported_facts, stated_follow_up: result.stated_follow_up },
        clinical_nlp_agent: result.clinical_entities,
        patient_context_agent: result.patient_context_agent,
        appointment_agent: appointment,
        notice: [data.notice, ...result.review_items].filter(Boolean).join(" "),
      });
    } catch (err) {
      if (contextRequest.current === requestAtStart) setAgentError(err instanceof Error ? err.message : "Could not connect to AI agents.");
    } finally { setAgentBusy(false); }
  }

  function chooseSpeechFile(file: File | null) {
    if (!file) return;
    if (!["wav", "mp3", "m4a", "webm", "ogg", "mp4", "flac", "aac"].includes(file.name.toLowerCase().split(".").pop() || "") || file.size > 25 * 1024 * 1024) {
      setSpeechError("Select a supported audio file up to 25 MB.");
      return;
    }
    setSpeechFile(file);
    setSpeechText("");
    setAgentResult(null);
    setAgentError("");
    setSpeechMeta(null);
    setSpeechError("");
  }

  async function startSpeechRecording() {
    setSpeechError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("Microphone recording is unavailable in this browser.");
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      streamRef.current = stream;
      recordingCancelled.current = false;
      chunksRef.current = [];
      const mime = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = mime ? new MediaRecorder(stream, {mimeType: mime}) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onerror = () => { setSpeechError("Recording failed."); setIsRecording(false); stream.getTracks().forEach(track => track.stop()); };
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        if (recordingCancelled.current) return;
        const type = recorder.mimeType || mime || "";
        const ext = type.includes("ogg") ? "ogg" : type.includes("mp4") ? "mp4" : type.includes("webm") ? "webm" : "";
        if (!ext) { setSpeechError("Unsupported recording format. Please upload an audio file instead."); return; }
        chooseSpeechFile(new File(chunksRef.current, `recording.${ext}`, {type}));
      };
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      streamRef.current?.getTracks().forEach(track => track.stop());
      setSpeechError(err instanceof Error ? err.message : "Microphone access failed.");
    }
  }

  function stopSpeechRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    setIsRecording(false);
  }

  async function transcribeSpeech() {
    if (!speechFile || speechBusy) return;
    setSpeechBusy(true);
    setSpeechError("");
    setSpeechText("");
    setAgentResult(null);
    setAgentError("");
    setSpeechMeta(null);
    try {
      const form = new FormData();
      form.append("audio", speechFile);
      const response = await fetch(`${API_URL}/api/transcribe-speech`, {method: "POST", body: form});
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Transcription failed.");
      setSpeechText(data.transcript || "");
      setSpeechMeta({language: data.language || "Unknown", duration: Number(data.duration_seconds) || 0, model: data.model || "Whisper"});
    } catch (err) {
      setSpeechError(err instanceof Error ? err.message : "Could not transcribe audio.");
    } finally {
      setSpeechBusy(false);
    }
  }

  function sendSpeechTo(tab: "summary" | "entities") {
    if (!speechText.trim()) return;
    setReport(speechText);
    setSummaryFile(null);
    setSummaryFileInfo(null);
    setSummary("");
    setEntities("");
    setError("");
    setActiveTab(tab);
  }
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [diabetesFeatures, setDiabetesFeatures] = useState<Record<string, string>>({});
  const [diabetesResult, setDiabetesResult] = useState<DiabetesResult | null>(null);
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskError, setRiskError] = useState("");
  const [patientsLoading, setPatientsLoading] = useState(false);

  const [summaryFile, setSummaryFile] = useState<File | null>(null);
  const [summaryFileInfo, setSummaryFileInfo] =
    useState<SummaryFileInfo | null>(null);

  const [addToKnowledgeBase, setAddToKnowledgeBase] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: "Hello! I'm MediMind AI. Ask me a healthcare-related educational question.",
    },
  ]);

  const tabs = [
    { id: "chat", label: "Medical Chatbot", icon: MessageSquare },
    { id: "summary", label: "Report Summary", icon: FileText },
    { id: "entities", label: "Entity Extraction", icon: Search },
    { id: "speech", label: "Speech to Text", icon: Mic },
    { id: "risk", label: "Diabetes Risk", icon: HeartPulse },
  ] as const;

  useEffect(() => {
    // Support direct launch from a patient's profile.
    const params = new URLSearchParams(window.location.search);
    const requestedPatientId = params.get("patient");
    const requestedTab = params.get("tab");
    if (requestedTab === "risk") setActiveTab("risk");
    if (requestedPatientId) setSelectedPatientId(requestedPatientId);

    async function loadPatients() {
      setPatientsLoading(true);
      try {
        const response = await fetch(`${API_URL}/api/patients`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Could not load patients.");
        setPatients(data.patients || []);
      } catch (err) {
        setRiskError(err instanceof Error ? err.message : "Could not load patients.");
      } finally {
        setPatientsLoading(false);
      }
    }
    loadPatients();
  }, []);

  async function runDiabetesPrediction() {
    setRiskError("");
    setDiabetesResult(null);
    const missing = diabetesFields.filter((field) => diabetesFeatures[field.key] === undefined || diabetesFeatures[field.key] === "");
    if (missing.length) { setRiskError(`Please complete all 21 fields. Missing: ${missing.map((field) => field.label).join(", ")}`); return; }
    const features = Object.fromEntries(diabetesFields.map((field) => [field.key, Number(diabetesFeatures[field.key])]));
    if (Object.values(features).some((value) => !Number.isFinite(value))) { setRiskError("All fields must contain valid numbers."); return; }
    setRiskLoading(true);
    try {
      const endpoint = selectedPatientId
        ? `${API_URL}/api/patients/${selectedPatientId}/diabetes-assessments`
        : `${API_URL}/api/predict-diabetes`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ features }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Diabetes assessment failed.");
      const result = selectedPatientId ? data.assessment : data;
      setDiabetesResult({
        prediction: Number(result.prediction),
        risk_probability: Number(result.risk_probability),
        threshold: Number(result.threshold ?? 0.5),
        model: result.model || "XGBoost",
        message: result.message || "Experimental model estimate only. Not a medical diagnosis.",
      });
    } catch (err) {
      setRiskError(err instanceof Error ? err.message : "Diabetes assessment failed.");
    } finally {
      setRiskLoading(false);
    }
  }

  // =====================================================
  // MEDICAL CHATBOT WITH RAG
  // =====================================================

  async function sendMessage() {
    if (!message.trim() || loading) return;

    const question = message.trim();

    setMessages((prev) => [
      ...prev,
      { role: "user", text: question },
    ]);

    setMessage("");
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to get AI response.");
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.response || "No response received.",
          sources: Array.isArray(data.sources) ? data.sources : [],
          rag_used: Boolean(data.rag_used),
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not connect to the AI backend."
      );
    } finally {
      setLoading(false);
    }
  }

  // =====================================================
  // HANDLE REPORT FILE SELECTION
  // =====================================================

  async function handleSummaryFile(file?: File) {
    if (!file) return;

    setError("");
    setSummary("");
    setSummaryFileInfo(null);

    const extension = file.name.split(".").pop()?.toLowerCase();

    if (extension !== "pdf" && extension !== "txt") {
      setError("Please select a PDF or TXT file.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Maximum file size is 10 MB.");
      return;
    }

    if (extension === "pdf") {
      setSummaryFile(file);
      setReport("");
      return;
    }

    try {
      const text = await file.text();

      if (!text.trim()) {
        throw new Error("The selected TXT file is empty.");
      }

      setSummaryFile(null);
      setReport(text);
      setSummaryFileInfo({
        filename: file.name,
        pages: 0,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to read TXT file."
      );
    }
  }

  // =====================================================
  // GENERATE SUMMARY + OPTIONAL RAG INDEXING
  // =====================================================

  async function generateSummary() {
    if (loading) return;

    if (!summaryFile && !report.trim()) {
      setError("Please upload a PDF or enter report text.");
      return;
    }

    setLoading(true);
    setError("");
    setSummary("");

    const selectedFile = summaryFile;
    const currentFileInfo = summaryFileInfo;

    try {
      let response: Response;

      if (selectedFile) {
        const formData = new FormData();

        formData.append("file", selectedFile);

        // Only PDFs can be added to the RAG knowledge base.
        formData.append(
          "add_to_knowledge_base",
          String(addToKnowledgeBase)
        );

        response = await fetch(`${API_URL}/api/summarize-pdf`, {
          method: "POST",
          body: formData,
        });
      } else {
        response = await fetch(`${API_URL}/api/summarize`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            report_text: report,
          }),
        });
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Summary generation failed."
        );
      }

      setSummary(data.summary || "No summary was returned.");

      if (selectedFile) {
        setSummaryFileInfo({
          filename: data.filename || selectedFile.name,
          pages: data.pages_processed || 0,
          indexed: Boolean(data.indexed_in_rag),
          alreadyIndexed: Boolean(data.already_indexed),
        });
      } else if (currentFileInfo) {
        setSummaryFileInfo(currentFileInfo);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Summary generation failed."
      );
    } finally {
      setLoading(false);
    }
  }

  // =====================================================
  // CLINICAL ENTITY EXTRACTION
  // =====================================================

  async function extractEntities() {
    if (!report.trim() || loading) return;

    setLoading(true);
    setError("");
    setEntities("");

    try {
      const response = await fetch(
        `${API_URL}/api/extract-entities`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clinical_text: report,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Entity extraction failed.");
      }

      setEntities(
        typeof data.entities === "string"
          ? data.entities
          : JSON.stringify(data.entities, null, 2)
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Extraction failed."
      );
    } finally {
      setLoading(false);
    }
  }

  // =====================================================
  // FRONTEND UI
  // =====================================================

  return (
    <div className="min-h-screen bg-[#f7f9fc] p-4 text-slate-800 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-7">

        {/* HEADER */}

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600">
              <Sparkles size={16} />
              Healthcare Intelligence
            </div>

            <h1 className="text-3xl font-bold text-slate-900">
              AI Intelligence
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Explore medical information using AI-powered tools.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            <ShieldCheck size={18} />
            Experimental AI tools
          </div>
        </div>

        {/* STATISTICS */}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "AI Modules", value: "05", icon: BrainCircuit },
            { label: "LLM Model", value: "Llama 3.2", icon: Sparkles },
            { label: "Backend", value: "FastAPI", icon: Activity },
            { label: "Processing", value: "Local AI", icon: Bot },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">{item.label}</p>
                <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
                  <item.icon size={19} />
                </div>
              </div>

              <h2 className="mt-4 text-2xl font-bold text-slate-900">
                {item.value}
              </h2>
            </div>
          ))}
        </div>

        {/* AI MODULES */}

        <div>
          <h2 className="mb-3 text-lg font-bold text-slate-900">
            AI Modules
          </h2>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setError("");
                  }}
                  className={`rounded-xl border p-4 text-left transition ${
                    selected
                      ? "border-indigo-500 bg-indigo-50 shadow-sm"
                      : "border-slate-200 bg-white hover:border-indigo-300"
                  }`}
                >
                  <Icon
                    size={22}
                    className={
                      selected ? "text-indigo-600" : "text-slate-500"
                    }
                  />

                  <p className="mt-3 text-sm font-semibold">
                    {tab.label}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* MAIN CONTENT */}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5">
            <h2 className="font-bold text-slate-900">
              {tabs.find((tab) => tab.id === activeTab)?.label}
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Connected to your local FastAPI and Ollama backend.
            </p>
          </div>

          <div className="p-5 sm:p-6">

            {/* MEDICAL CHATBOT */}

            {activeTab === "chat" && (
              <div className="space-y-4">
                <div className="flex min-h-[350px] flex-col gap-5 rounded-xl bg-slate-50 p-4">
                  {messages.map((item, index) => (
                    <div
                      key={index}
                      className={`flex gap-3 ${
                        item.role === "user"
                          ? "justify-end"
                          : "justify-start"
                      }`}
                    >
                      {item.role === "assistant" && (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
                          <Bot size={19} />
                        </div>
                      )}

                      <div className="max-w-[85%] space-y-3">
                        <div
                          className={`whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 ${
                            item.role === "user"
                              ? "bg-indigo-600 text-white"
                              : "border border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          {item.text}
                        </div>

                        {/* RAG SOURCES */}

                        {item.role === "assistant" &&
                          item.sources &&
                          item.sources.length > 0 && (
                            <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
                              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-indigo-900">
                                <BookOpen size={17} />
                                Document Sources
                              </div>

                              <div className="space-y-2">
                                {item.sources.map((source, sourceIndex) => (
                                  <div
                                    key={`${source.filename}-${source.page}-${sourceIndex}`}
                                    className="rounded-lg border border-indigo-100 bg-white p-3"
                                  >
                                    <div className="flex items-start gap-2">
                                      <FileText
                                        size={17}
                                        className="mt-0.5 shrink-0 text-indigo-600"
                                      />

                                      <div className="min-w-0 flex-1">
                                        <p className="break-all text-sm font-medium text-slate-800">
                                          {source.filename}
                                        </p>

                                        <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500">
                                          <span>Page {source.page}</span>

                                          {typeof source.relevance_score === "number" && (
                                            <span>
                                              Relevance: {source.relevance_score.toFixed(3)}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              <p className="mt-3 text-xs text-indigo-700">
                                This response used information retrieved from your indexed documents.
                              </p>
                            </div>
                          )}

                        {item.role === "assistant" &&
                          item.rag_used === false &&
                          (!item.sources || item.sources.length === 0) && (
                            <p className="text-xs text-slate-400">
                              General AI response — no matching document sources were returned.
                            </p>
                          )}
                      </div>

                      {item.role === "user" && (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600">
                          <User size={18} />
                        </div>
                      )}
                    </div>
                  ))}

                  {loading && activeTab === "chat" && (
                    <div className="flex items-center gap-2 text-sm text-indigo-600">
                      <Loader2 size={18} className="animate-spin" />
                      MediMind AI is thinking...
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") sendMessage();
                    }}
                    placeholder="Ask a healthcare question..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                  />

                  <button
                    onClick={sendMessage}
                    disabled={loading || !message.trim()}
                    className="rounded-xl bg-indigo-600 px-5 text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Send size={19} />
                  </button>
                </div>
              </div>
            )}

            {/* REPORT SUMMARY + RAG */}

            {activeTab === "summary" && (
              <div className="space-y-5">

                <div>
                  <h3 className="font-semibold text-slate-900">
                    Medical Report Analysis
                  </h3>

                  <p className="mt-1 text-sm text-slate-500">
                    Upload a PDF to extract its text, generate an AI summary, and optionally add it to your knowledge base.
                  </p>
                </div>

                {/* PDF UPLOAD */}

                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50">
                  <div className="mb-3 rounded-xl bg-indigo-100 p-4 text-indigo-600">
                    <Upload size={26} />
                  </div>

                  <span className="font-semibold text-slate-800">
                    Upload Medical Report
                  </span>

                  <span className="mt-2 text-sm text-slate-500">
                    Click to select PDF or TXT file
                  </span>

                  <span className="mt-1 text-xs text-slate-400">
                    Maximum file size: 10 MB
                  </span>

                  <input
                    type="file"
                    accept=".pdf,.txt,application/pdf,text/plain"
                    className="hidden"
                    disabled={loading}
                    onChange={(e) => {
                      handleSummaryFile(e.target.files?.[0]);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>

                {/* SELECTED PDF */}

                {summaryFile && (
                  <div className="flex items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
                    <FileText className="shrink-0 text-indigo-600" size={24} />

                    <div className="min-w-0 flex-1">
                      <p className="break-all text-sm font-semibold text-slate-800">
                        {summaryFile.name}
                      </p>

                      <p className="text-xs text-slate-500">
                        {(summaryFile.size / 1024).toFixed(1)} KB · PDF ready for analysis
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSummaryFile(null);
                        setSummary("");
                        setSummaryFileInfo(null);
                        setError("");
                      }}
                      className="text-sm text-red-500 hover:text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                )}

                {/* TXT FILE INFO */}

                {!summaryFile && summaryFileInfo?.filename && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-700">
                    <CheckCircle2 size={18} />
                    {summaryFileInfo.filename} loaded successfully.
                  </div>
                )}

                {/* RAG CHECKBOX - PDF ONLY */}

                {summaryFile && (
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={addToKnowledgeBase}
                        onChange={(e) =>
                          setAddToKnowledgeBase(e.target.checked)
                        }
                        disabled={loading}
                        className="mt-1 h-4 w-4 accent-indigo-600"
                      />

                      <div className="flex-1">
                        <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                          <Database size={17} className="text-indigo-600" />
                          Also add this report to AI Knowledge Base (RAG)
                        </span>

                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          The PDF will be split into chunks, converted into embeddings, and stored in FAISS. Your AI chatbot can then retrieve information from it.
                        </p>
                      </div>
                    </label>

                    <div className="mt-3 flex items-start gap-2 border-t border-indigo-100 pt-3 text-xs text-indigo-700">
                      <Info size={15} className="mt-0.5 shrink-0" />
                      Duplicate documents with the same original filename will not be indexed again.
                    </div>
                  </div>
                )}

                {/* MANUAL TEXT INPUT */}

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Or paste medical report text
                  </label>

                  <textarea
                    value={report}
                    onChange={(e) => {
                      setReport(e.target.value);
                      setSummaryFile(null);
                      setSummaryFileInfo(null);
                      setSummary("");
                    }}
                    placeholder="Paste medical report text here..."
                    className="min-h-[180px] w-full rounded-xl border border-slate-200 p-4 text-sm outline-none focus:border-indigo-500"
                  />
                </div>

                {/* GENERATE BUTTON */}

                <button
                  onClick={generateSummary}
                  disabled={loading || (!summaryFile && !report.trim())}
                  className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Analyzing Report...
                    </>
                  ) : (
                    <>
                      <Sparkles size={18} />
                      Generate AI Summary
                    </>
                  )}
                </button>

                {/* SUMMARY RESULT */}

                {summary && (
                  <div className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-4">
                      <div className="rounded-lg bg-indigo-100 p-2 text-indigo-600">
                        <FileText size={20} />
                      </div>

                      <div>
                        <h3 className="font-bold text-slate-900">
                          AI Medical Report Summary
                        </h3>

                        <p className="text-xs text-slate-500">
                          Generated using Llama 3.2
                        </p>
                      </div>
                    </div>

                    {summaryFileInfo && (
                      <div className="mb-4 flex flex-wrap gap-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                        <span className="flex items-center gap-2">
                          <FileText size={15} />
                          {summaryFileInfo.filename}
                        </span>

                        {summaryFileInfo.pages > 0 && (
                          <span>
                            {summaryFileInfo.pages} pages processed
                          </span>
                        )}
                      </div>
                    )}

                    {/* RAG INDEXING STATUS */}

                    {summaryFile && summaryFileInfo && (
                      <div
                        className={`mb-4 flex items-start gap-3 rounded-xl border p-4 ${
                          summaryFileInfo.indexed
                            ? "border-emerald-200 bg-emerald-50"
                            : "border-slate-200 bg-slate-50"
                        }`}
                      >
                        {summaryFileInfo.indexed ? (
                          <CheckCircle2
                            size={20}
                            className="mt-0.5 shrink-0 text-emerald-600"
                          />
                        ) : (
                          <Info
                            size={20}
                            className="mt-0.5 shrink-0 text-slate-500"
                          />
                        )}

                        <div>
                          <p className="text-sm font-semibold text-slate-800">
                            {summaryFileInfo.indexed
                              ? summaryFileInfo.alreadyIndexed
                                ? "Already in AI Knowledge Base"
                                : "Successfully added to AI Knowledge Base"
                              : "Summary generated without RAG indexing"}
                          </p>

                          <p className="mt-1 text-xs leading-5 text-slate-600">
                            {summaryFileInfo.indexed
                              ? "You can now ask the Medical Chatbot questions about this document."
                              : "This PDF was summarized but was not added to the chatbot knowledge base."}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="whitespace-pre-wrap text-sm leading-7 text-slate-700">
                      {summary}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* DIABETES RISK PREDICTION */}

            {activeTab === "risk" && (
              <div className="space-y-6">
                <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
                  <div className="flex items-start gap-3">
                    <HeartPulse className="mt-0.5 shrink-0 text-indigo-600" size={21} />
                    <div>
                      <h3 className="font-semibold text-indigo-950">Experimental Diabetes Model</h3>
                      <p className="mt-1 text-sm leading-6 text-indigo-800">
                        Enter the 21 indicators in the same coding format used by the CDC dataset on which this model was trained.
                        When a patient is selected, the assessment is saved to Supabase and appears in that patient’s profile history. Without a selected patient, it is not saved.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-700">Patient (optional)</label>
                    <select
                      value={selectedPatientId}
                      onChange={(e) => setSelectedPatientId(e.target.value)}
                      disabled={patientsLoading}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-indigo-500"
                    >
                      <option value="">{patientsLoading ? "Loading patients..." : "No patient selected"}</option>
                      {patients.map((patient) => (
                        <option key={patient.id} value={patient.id}>{patient.name}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-slate-400">Patient profile data does not automatically fill health indicators.</p>
                  </div>
                  <div className="flex items-end">
                    <div className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                      All 21 inputs are required. Use verified patient information; do not guess or use this prototype for clinical decisions.
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {diabetesFields.map((field) => (
                    <div key={field.key}>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">{field.label}</label>
                      {field.kind === "select" ? (
                        <select
                          value={diabetesFeatures[field.key] ?? ""}
                          onChange={(e) => setDiabetesFeatures((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-indigo-500"
                        >
                          <option value="">Select...</option>
                          {(field.options || []).map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="number"
                          min={field.kind === "binary" ? 0 : field.min}
                          max={field.kind === "binary" ? 1 : field.max}
                          step={field.kind === "binary" ? 1 : field.step}
                          value={diabetesFeatures[field.key] ?? ""}
                          onChange={(e) => setDiabetesFeatures((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          placeholder={field.kind === "binary" ? "0 or 1" : "Enter value"}
                          className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-indigo-500"
                        />
                      )}
                      <p className="mt-1 text-xs text-slate-400">{field.help}</p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={runDiabetesPrediction}
                    disabled={riskLoading}
                    className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {riskLoading ? <Loader2 size={18} className="animate-spin" /> : <Activity size={18} />}
                    {riskLoading ? "Running Model..." : "Run Experimental Assessment"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiabetesFeatures({});
                      setDiabetesResult(null);
                      setRiskError("");
                    }}
                    className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Clear Form
                  </button>
                </div>

                {riskError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{riskError}</div>
                )}

                {diabetesResult && (
                  <div className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <h3 className="font-bold text-slate-900">Model Output</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {selectedPatientId ? `Selected patient: ${patients.find((p) => p.id === selectedPatientId)?.name ?? "Patient"}` : "No patient linked"}
                        </p>
                      </div>
                      <span className="w-fit rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">
                        {diabetesResult.prediction === 1 ? "Positive class predicted" : "Negative class predicted"}
                      </span>
                    </div>
                    <div className="mt-5 grid gap-4 sm:grid-cols-3">
                      <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-xs text-slate-500">Estimated positive-class probability</p>
                        <p className="mt-1 text-2xl font-bold text-slate-900">{diabetesResult.risk_probability.toFixed(2)}%</p>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-xs text-slate-500">Classification threshold</p>
                        <p className="mt-1 text-2xl font-bold text-slate-900">{(diabetesResult.threshold * 100).toFixed(0)}%</p>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-xs text-slate-500">Model</p>
                        <p className="mt-1 text-2xl font-bold text-slate-900">{diabetesResult.model}</p>
                      </div>
                    </div>
                    <p className="mt-4 text-sm leading-6 text-slate-600">{diabetesResult.message}</p>
                  </div>
                )}
              </div>
            )}

            {/* ENTITY EXTRACTION */}

            {activeTab === "entities" && (
              <div className="space-y-4">
                <textarea
                  value={report}
                  onChange={(e) => setReport(e.target.value)}
                  placeholder="Paste clinical notes or medical report text..."
                  className="min-h-[220px] w-full rounded-xl border border-slate-200 p-4 text-sm outline-none focus:border-indigo-500"
                />

                <button
                  onClick={extractEntities}
                  disabled={loading || !report.trim()}
                  className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Search size={17} />
                  )}
                  Extract Clinical Entities
                </button>

                {entities && (
                  <div className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm leading-7 text-slate-700">
                    {entities}
                  </div>
                )}
              </div>
            )}

            {/* SPEECH TO TEXT */}

            {activeTab === "speech" && (
              <div className="space-y-5">
                <div className="flex flex-col items-center rounded-xl bg-slate-50 p-8 text-center">
                  <div className="mb-5 rounded-full bg-indigo-100 p-6 text-indigo-600"><Mic size={35} /></div>
                  <h3 className="text-lg font-bold text-slate-900">Medical Speech Recognition</h3>
                  <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">Upload or record synthetic audio to transcribe locally with Whisper. Use test data only in this prototype.</p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <label className="cursor-pointer rounded-xl border border-indigo-200 bg-white px-6 py-3 text-sm font-semibold text-indigo-600 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
                      <Upload size={17} className="mr-2 inline" />Upload Audio
                      <input type="file" className="hidden" accept=".wav,.mp3,.m4a,.webm,.ogg,.mp4,.flac,.aac" disabled={isRecording || speechBusy || agentBusy} onChange={e => { chooseSpeechFile(e.target.files?.[0] || null); e.currentTarget.value = ""; }} />
                    </label>
                    <button type="button" disabled={speechBusy || agentBusy} onClick={isRecording ? stopSpeechRecording : startSpeechRecording} className={`rounded-xl px-6 py-3 text-sm font-semibold text-white disabled:opacity-50 ${isRecording ? "bg-red-500" : "bg-indigo-600"}`}>
                      <Mic size={17} className="mr-2 inline" />{isRecording ? "Stop Recording" : "Start Recording"}
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-slate-400">{isRecording ? "Recording… click Stop when finished." : "WAV, MP3, M4A, WEBM, OGG, MP4, FLAC, AAC · Maximum 25 MB"}</p>
                </div>
                {speechFile && (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm">
                    <FileText className="text-indigo-600" size={22} />
                    <span className="min-w-0 flex-1 break-all font-medium">{speechFile.name} · {(speechFile.size / 1024).toFixed(1)} KB</span>
                    <button type="button" disabled={speechBusy || isRecording || agentBusy} onClick={() => {setSpeechFile(null); setSpeechText(""); setSpeechMeta(null); setSpeechError(""); setAgentResult(null); setAgentError("");}} className="text-red-600 disabled:opacity-50">Remove</button>
                  </div>
                )}
                <button type="button" onClick={transcribeSpeech} disabled={!speechFile || speechBusy || isRecording || agentBusy} className="flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                  {speechBusy ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                  {speechBusy ? "Transcribing with Whisper…" : "Transcribe Audio"}
                </button>
                {speechError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{speechError}</div>}
                {speechMeta && <div className="flex flex-wrap gap-3 text-xs text-slate-600"><span>Language: {speechMeta.language}</span><span>Duration: {speechMeta.duration.toFixed(2)}s</span><span>Model: {speechMeta.model}</span></div>}
                {(speechMeta || speechText) && (
                  <div className="space-y-3">
                    <label className="block text-sm font-semibold text-slate-700">Transcribed text (editable)</label>
                    <textarea value={speechText} disabled={agentBusy} onChange={e => { setSpeechText(e.target.value); setAgentResult(null); setAgentError(""); }} disabled={agentBusy} className="min-h-[180px] w-full rounded-xl border border-slate-200 p-4 text-sm outline-none focus:border-indigo-500" placeholder="No speech detected. Try another recording." />
                    <p className="text-xs text-amber-700">Experimental transcription. Review against the recording before using the text. Not for clinical decisions.</p>
                    <section className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                      <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Database size={18} /> Agent 3 — Authorized patient record preview</h4>
                      <p className="text-xs text-slate-600">Select a patient available to your signed-in account. Records are fetched read-only. When you run agents, authorized metadata is retrieved again by the coordinator and displayed separately; it is not sent to Ollama. Use synthetic records only.</p>
                      <label className="block text-sm font-medium text-slate-700">Patient
                        <select value={contextPatientId} disabled={agentBusy} onChange={e => setContextPatientId(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 disabled:opacity-50">
                          <option value="">Select authorized patient</option>
                          {contextPatients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </label>
                      {contextPatientId && <button type="button" disabled={contextBusy || agentBusy} onClick={() => setContextRefresh(v => v + 1)} className="text-sm font-semibold text-indigo-600 disabled:opacity-50">Refresh records</button>}
                      {contextBusy && <p role="status" className="text-sm text-indigo-600">Loading authorized records…</p>}
                      {contextError && <p role="alert" className="text-sm text-red-700">{contextError}</p>}
                      {contextData && <div className="space-y-3">
                        {([
                          ["Medical reports", contextData.medical_reports, ["filename", "category", "created_at"]],
                          ["Appointments", contextData.appointments, ["doctor", "appointment_type", "appointment_date", "appointment_time", "status"]],
                          ["Diabetes model history", contextData.diabetes_assessments, ["prediction", "risk_probability", "threshold", "model", "created_at"]],
                          ["Chest X-ray record metadata", contextData.chest_xray_assessments, ["id", "created_at"]]
                        ] as [string, RecordRow[], string[]][]).map(([label, rows, fields]) => (
                          <div key={label} className="rounded-xl border border-slate-200 bg-white p-3">
                            <h5 className="text-sm font-semibold text-slate-900">{label} ({rows.length})</h5>
                            {rows.length ? <ul className="mt-2 space-y-2 text-xs text-slate-600">{rows.map((row, i) => <li key={String(row.id ?? i)} className="break-words border-t border-slate-100 pt-2">{fields.filter(k => row[k] != null).map(k => `${k.replaceAll("_", " ")}: ${String(row[k])}`).join(" · ") || "Record available"}</li>)}</ul> : <p className="mt-1 text-xs text-slate-500">No accessible records returned.</p>}
                          </div>
                        ))}
                        <p className="text-xs text-slate-600">{contextData.notice}</p>
                      </div>}
                    </section>
                    <button type="button" onClick={runSpeechAgents} disabled={!speechText.trim() || agentBusy || speechBusy || isRecording || contextBusy || !contextPatientId || !contextData || contextData.patient_id !== contextPatientId} className="flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                      {agentBusy ? <Loader2 size={18} className="animate-spin" /> : <BrainCircuit size={18} />}
                      {agentBusy ? "Running AI Agents…" : "Run AI Agents"}
                    </button>
                    {agentBusy && <p role="status" className="text-sm text-indigo-600">Agent 5 is coordinating the four agents and preparing the consolidated report. This may take a few minutes.</p>}
                    {agentError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{agentError}</div>}
                    {agentResult && (
                      <article aria-label="Consolidated conversation report" className="space-y-5 rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm">
                        <header className="space-y-2 border-b border-slate-200 pb-4">
                          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">MediMind AI · Experimental workflow</p>
                          <h3 className="text-xl font-bold text-slate-900">Consolidated Conversation Report</h3>
                          <p className="text-sm text-slate-600">Transcript-derived findings and separately retrieved authorized database metadata. Only the transcript is sent to the local AI agents. Review against the source; synthetic records only.</p>
                        </header>
                        <h3 className="flex items-center gap-2 font-bold text-slate-900"><CheckCircle2 size={20} className="text-indigo-600" /> Agent 5 — Coordinated Results</h3>
                        <div className="grid gap-4 sm:grid-cols-2">
                          {[
                            {title:"Reported facts · Agent 1", items:agentResult.summary_agent.reported_facts},
                            {title:"Symptoms", items:agentResult.clinical_nlp_agent.symptoms},
                            {title:"Medications", items:agentResult.clinical_nlp_agent.medications},
                            {title:"Conditions", items:agentResult.clinical_nlp_agent.conditions},
                          ].map(group => (
                            <section key={group.title} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                              <h4 className="text-sm font-semibold text-slate-900">{group.title}</h4>
                              {Array.isArray(group.items) && group.items.length > 0 ? (
                                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{group.items.map((item,index) => <li key={index}>{item}</li>)}</ul>
                              ) : <p className="mt-2 text-sm text-slate-500">None extracted — not necessarily absent.</p>}
                            </section>
                          ))}
                        </div>

                        {agentResult.patient_context_agent && (
                          <section className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                            <h4 className="flex items-center gap-2 font-semibold text-indigo-900"><UserRound size={19} /> Agent 3 — Patient Context</h4>
                            <div className="grid gap-3 sm:grid-cols-2">
                              {([
                                ["Medical reports", agentResult.patient_context_agent.medical_reports, ["filename", "category", "created_at"]],
                                ["Appointments", agentResult.patient_context_agent.appointments, ["doctor", "appointment_type", "appointment_date", "appointment_time", "status"]],
                                ["Diabetes model history", agentResult.patient_context_agent.diabetes_assessments, ["prediction", "risk_probability", "threshold", "model", "created_at"]],
                                ["Chest X-ray metadata", agentResult.patient_context_agent.chest_xray_assessments, ["id", "created_at"]],
                              ] as [string, RecordRow[], string[]][]).map(([title, rows, fields]) => (
                                <div key={title} className="rounded-xl border border-slate-200 bg-white p-4">
                                  <h5 className="text-sm font-semibold text-slate-900">{title} ({rows.length})</h5>
                                  {rows.length ? <ul className="mt-2 space-y-2 text-xs text-slate-600">{rows.map((row, i) => <li key={String(row.id ?? i)} className="break-words border-t border-slate-100 pt-2">{fields.filter(k => row[k] != null).map(k => `${k.replaceAll("_", " ")}: ${String(row[k])}`).join(" · ")}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No accessible records returned.</p>}
                                </div>
                              ))}
                            </div>
                            <p className="text-xs text-slate-500">{agentResult.patient_context_agent.notice}</p>
                            <p className="text-xs text-slate-500">Authorized database metadata only; not interpreted by the model or a clinical diagnosis.</p>
                          </section>
                        )}
                        {agentResult.appointment_agent && (
                          <section className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                            <h4 className="flex items-center gap-2 font-semibold text-indigo-900"><CalendarDays size={19} /> Agent 4 — Appointment Information</h4>
                            <p className="text-sm text-slate-700">Appointment or follow-up mentioned: <strong>{agentResult.appointment_agent.appointment_mentioned ? "Yes" : "No"}</strong></p>
                            <div className="grid gap-3 sm:grid-cols-2">
                              {[
                                {title: "Dates", items: agentResult.appointment_agent.explicit_dates},
                                {title: "Times", items: agentResult.appointment_agent.explicit_times},
                                {title: "Provider", items: agentResult.appointment_agent.explicit_provider},
                                {title: "Location", items: agentResult.appointment_agent.explicit_location},
                                {title: "Follow-up", items: agentResult.appointment_agent.explicit_follow_up},
                              ].map(group => (
                                <div key={group.title} className="rounded-xl border border-slate-200 bg-white p-4">
                                  <h5 className="text-sm font-semibold text-slate-900">{group.title}</h5>
                                  {group.items.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{group.items.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">Not explicitly extracted.</p>}
                                </div>
                              ))}
                            </div>
                            <p className="text-xs text-slate-500">Experimental extraction from the transcript. Verify against the source. No appointment was booked or changed.</p>
                          </section>
                        )}
                        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                          <h4 className="text-sm font-semibold text-amber-900">Review and safety notes</h4>
                          <p className="mt-2 text-sm text-amber-800">{agentResult.notice || "Experimental output. Verify against the transcript. Not medical advice."}</p>
                          <p className="mt-2 text-xs text-amber-800">No appointment was booked. Authorized database metadata was retrieved separately and not sent to Ollama. No clinical diagnosis was performed.</p>
                        </section>
                      </article>
                    )}
                    <div className="flex flex-wrap gap-3">
                      <button type="button" disabled={!speechText.trim() || agentBusy} onClick={() => sendSpeechTo("summary")} className="rounded-xl border border-indigo-200 px-4 py-3 text-sm font-semibold text-indigo-600 disabled:opacity-50">Send to Summary</button>
                      <button type="button" disabled={!speechText.trim() || agentBusy} onClick={() => sendSpeechTo("entities")} className="rounded-xl border border-indigo-200 px-4 py-3 text-sm font-semibold text-indigo-600 disabled:opacity-50">Send to Entity Extraction</button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ERROR */}

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {error}
              </div>
            )}
          </div>
        </div>

        {/* MEDICAL SAFETY NOTICE */}

        <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <ShieldCheck
            className="shrink-0 text-amber-600"
            size={21}
          />

          <div>
            <h3 className="text-sm font-semibold text-amber-900">
              Medical Safety Notice
            </h3>

            <p className="mt-1 text-xs leading-5 text-amber-800">
              AI-generated content is experimental educational information,
              not a diagnosis or treatment recommendation. Have medical
              information reviewed by a qualified healthcare professional.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
