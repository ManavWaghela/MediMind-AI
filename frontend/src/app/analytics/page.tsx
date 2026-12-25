"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BrainCircuit,
  HeartPulse,
  Search,
  ShieldCheck,
  Users,
  RefreshCw,
  Loader2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Patient = {
  id: string;
  name: string;
  age?: number;
  gender?: string;
  phone?: string;
  email?: string;
  condition?: string;
  status?: string;
  created_at?: string;
};

type Assessment = {
  id: string;
  patient_id: string;
  prediction: number;
  risk_probability: number;
  threshold: number;
  model: string;
  message?: string;
  created_at: string;
};

type Xray = {
  id: string; patient_id: string; prediction?: string; predicted_class?: string;
  pneumonia_probability?: number; pneumonia_score?: number; pneumonia_confidence?: number;
  probabilities?: Record<string, number>; created_at: string;
};
type PatientAssessment = {
  patient: Patient;
  assessment: Assessment | null;
  xray: Xray | null;
  diabetesHistory: Assessment[];
  xrayHistory: Xray[];
  diabetesFailed: boolean;
  xrayFailed: boolean;
};
const xscore = (x: Xray): number | null => {
  const v = x.pneumonia_probability ?? x.pneumonia_score ?? x.pneumonia_confidence ?? x.probabilities?.PNEUMONIA ?? x.probabilities?.pneumonia;
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
};
const xlabel = (x: Xray) => x.prediction ?? x.predicted_class ?? "Unknown";
function Trend({data, title, description, color, gradient}: {data:{date:string; average:number}[]; title:string; description:string; color:string; gradient:string}) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="font-bold text-slate-900">{title}</h2><p className="mt-1 text-xs text-slate-500">{description}</p>
    {data.length ? <div className="mt-5 h-[280px]"><ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data}><defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={color} stopOpacity={0.25}/><stop offset="95%" stopColor={color} stopOpacity={0.02}/></linearGradient></defs>
      <CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="date" tick={{fontSize:11}}/><YAxis domain={[0,100]} unit="%" tick={{fontSize:11}}/><Tooltip/><Area type="monotone" dataKey="average" stroke={color} fill={`url(#${gradient})`} strokeWidth={2.5}/>
      </AreaChart></ResponsiveContainer></div> : <div className="mt-5 flex h-[280px] items-center justify-center rounded-xl bg-slate-50/70 text-sm text-slate-400">No available scores to display.</div>}
  </div>;
}

function formatDateTime(value?: string) {
  if (!value || Number.isNaN(Date.parse(value))) return "—";
  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

function changeText(current: number | null, previous: number | null) {
  if (current === null || previous === null) return "No earlier comparable score";
  const delta = current - previous;
  if (Math.abs(delta) < 0.005) return "No change from previous assessment";
  return `${delta > 0 ? "+" : ""}${delta.toFixed(2)} percentage points vs previous`;
}

function PatientHistory({ row }: { row: PatientAssessment }) {
  const [tab, setTab] = useState<"diabetes" | "xray">("diabetes");
  const points = useMemo(() => {
    const history = tab === "diabetes"
      ? row.diabetesHistory.map(a => ({ id:a.id, date:a.created_at, score:Number(a.risk_probability), label:a.prediction === 1 ? "Positive (1)" : "Negative (0)" }))
      : row.xrayHistory.map(x => ({ id:x.id, date:x.created_at, score:xscore(x), label:xlabel(x) }));
    return history.sort((a,b) => Date.parse(a.date)-Date.parse(b.date));
  }, [row, tab]);
  const valid = points.filter((p): p is typeof p & {score:number} => p.score !== null && Number.isFinite(p.score) && p.score >= 0 && p.score <= 100);
  const latest = valid[valid.length-1];
  const previous = valid[valid.length-2];
  const color = tab === "diabetes" ? "#6366f1" : "#0d9488";
  const failed = tab === "diabetes" ? row.diabetesFailed : row.xrayFailed;
  return (
    <div className="space-y-4 rounded-xl bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-bold text-slate-900">Patient AI Intelligence Panel</h3><p className="text-xs text-slate-500">Saved assessments in chronological order · local timestamps</p></div>
        <div className="flex gap-2">
          {(["diabetes","xray"] as const).map(t => <button key={t} type="button" onClick={()=>setTab(t)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${tab===t?"bg-indigo-600 text-white":"border bg-white text-slate-600"}`}>{t==="diabetes"?"Diabetes":"Chest X-ray"}</button>)}
        </div>
      </div>
      {failed ? <p className="text-sm text-amber-700">History unavailable. Retry using Refresh.</p> : points.length === 0 ? <p className="text-sm text-slate-500">Not assessed.</p> : <>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border bg-white p-3"><p className="text-xs text-slate-500">Saved assessments</p><p className="mt-1 text-xl font-bold">{points.length}</p></div>
          <div className="rounded-lg border bg-white p-3"><p className="text-xs text-slate-500">Latest available score</p><p className="mt-1 text-xl font-bold">{latest ? latest.score.toFixed(2)+"%" : "Unavailable"}</p></div>
          <div className="rounded-lg border bg-white p-3"><p className="text-xs text-slate-500">Recorded change</p><p className="mt-1 text-sm font-semibold">{changeText(latest?.score ?? null,previous?.score ?? null)}</p></div>
        </div>
        {valid.length > 0 && <div className="h-64 rounded-xl border bg-white p-3">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={valid.map((p,i)=>({...p, sequence:i+1}))}>
              <CartesianGrid strokeDasharray="3 3" vertical={false}/>
              <XAxis dataKey="sequence" label={{value:"Assessment order",position:"insideBottom",offset:-4}} tick={{fontSize:11}}/>
              <YAxis domain={[0,100]} unit="%" tick={{fontSize:11}}/>
              <Tooltip labelFormatter={v=>`Assessment ${v}`} formatter={v=>typeof v==="number"?v.toFixed(2)+"%":String(v)}/>
              <Area type="linear" dataKey="score" stroke={color} fill={color} fillOpacity={0.12} strokeWidth={2} dot={{r:4}}/>
            </AreaChart>
          </ResponsiveContainer>
        </div>}
        <div className="overflow-x-auto rounded-lg border bg-white"><table className="w-full min-w-[400px] text-left text-xs">
          <thead className="bg-slate-100"><tr><th className="p-3">Timestamp</th><th className="p-3">Model output</th><th className="p-3">Score</th></tr></thead>
          <tbody className="divide-y">{[...points].reverse().map(p=><tr key={p.id}><td className="p-3">{formatDateTime(p.date)}</td><td className="p-3">{p.label}</td><td className="p-3">{p.score===null?"Unavailable":p.score.toFixed(2)+"%"}</td></tr>)}</tbody>
        </table></div>
        <p className="text-xs text-slate-500">Changes describe recorded model outputs only. They do not establish clinical improvement, deterioration, or future risk. Repeated images and different acquisition conditions can affect comparisons.</p>
      </>}
    </div>
  );
}

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

const DISTRIBUTION_COLORS = ["#10b981", "#f59e0b", "#ef4444"];

function formatDate(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}

function probabilityBand(value: number) {
  // Display bands describe model-estimated probability only; they are not clinical risk categories.
  if (value >= 50) return "50% and above";
  if (value >= 30) return "30%–49.99%";
  return "Below 30%";
}

export default function RiskAnalyticsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientAssessments, setPatientAssessments] = useState<PatientAssessment[]>([]);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filter, setFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [historyWarning, setHistoryWarning] = useState("");

  const loadAnalytics = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    setHistoryWarning("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/patients`, {
        method: "GET",
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.detail || payload.message || "Unable to load patients.");
      }

      const records: Patient[] = Array.isArray(payload)
        ? payload
        : Array.isArray(payload.patients)
          ? payload.patients
          : Array.isArray(payload.data)
            ? payload.data
            : [];
      setPatients(records);

      const historyResults = await Promise.all(records.map(async patient => {
        async function getHistory<T>(path: string, keys: string[]): Promise<T[]> {
          const res = await fetch(`${API_BASE_URL}/api/patients/${patient.id}/${path}`, {cache:"no-store"});
          if (!res.ok) throw new Error("History unavailable");
          const body = await res.json();
          if (Array.isArray(body)) return body;
          for (const key of keys) if (Array.isArray(body?.[key])) return body[key];
          throw new Error("Unexpected response");
        }
        const [d,x] = await Promise.allSettled([
          getHistory<Assessment>("diabetes-assessments",["assessments","data"]),
          getHistory<Xray>("chest-xray-assessments",["assessments","chest_xray_assessments","data"]),
        ]);
        const latest = <T extends {created_at:string}>(items:T[]) => [...items].sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0))[0] ?? null;
        return {patient, assessment:d.status==="fulfilled"?latest(d.value):null, xray:x.status==="fulfilled"?latest(x.value):null, diabetesHistory:d.status==="fulfilled"?d.value:[], xrayHistory:x.status==="fulfilled"?x.value:[], diabetesFailed:d.status==="rejected", xrayFailed:x.status==="rejected"};
      }));
      const df = historyResults.filter(r=>r.diabetesFailed).length;
      const xf = historyResults.filter(r=>r.xrayFailed).length;
      if (df || xf) setHistoryWarning(`Incomplete data: diabetes unavailable for ${df} patient(s), X-ray unavailable for ${xf} patient(s). Unavailable is not the same as not assessed.`);
      setPatientAssessments(historyResults);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect to the backend.");
      setPatients([]);
      setPatientAssessments([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const allAssessments = useMemo(() => {
    return patientAssessments
      .flatMap((item) => item.assessment ? [item.assessment] : [])
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [patientAssessments]);

  const latestPatientRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return patientAssessments.filter(({ patient, assessment, xray, diabetesFailed, xrayFailed }) => {
      const matchesSearch =
        !query ||
        (patient.name || "").toLowerCase().includes(query) ||
        (patient.id || "").toLowerCase().includes(query) ||
        (patient.condition || "").toLowerCase().includes(query);
      const matchesFilter =
        filter === "All" ||
        (filter === "Assessed" && Boolean(assessment || xray)) ||
        (filter === "Both" && Boolean(assessment && xray)) ||
        (filter === "Xray" && Boolean(xray)) ||
        (filter === "Not assessed" && !assessment && !xray && !diabetesFailed && !xrayFailed) ||
        (filter === "Positive" && assessment?.prediction === 1) ||
        (filter === "Negative" && assessment?.prediction === 0);
      return matchesSearch && matchesFilter;
    });
  }, [patientAssessments, search, filter]);

  const totalAssessments = allAssessments.length;
  const xrays = patientAssessments.flatMap(r=>r.xray?[r.xray]:[]);
  const monitored = patientAssessments.filter(r=>r.assessment || r.xray).length;
  const both = patientAssessments.filter(r=>r.assessment && r.xray).length;
  const scores = xrays.map(xscore).filter((v):v is number=>v!==null);
  const xavg = scores.length ? scores.reduce((a,b)=>a+b,0)/scores.length : null;
  const positiveCount = allAssessments.filter((item) => item.prediction === 1).length;
  const averageProbability = totalAssessments
    ? allAssessments.reduce((sum, item) => sum + Number(item.risk_probability || 0), 0) / totalAssessments
    : 0;

  const distribution = useMemo(() => [
    {
      name: "Below 30%",
      value: allAssessments.filter((item) => Number(item.risk_probability) < 30).length,
      color: DISTRIBUTION_COLORS[0],
    },
    {
      name: "30%–49.99%",
      value: allAssessments.filter(
        (item) => Number(item.risk_probability) >= 30 && Number(item.risk_probability) < 50
      ).length,
      color: DISTRIBUTION_COLORS[1],
    },
    {
      name: "50% and above",
      value: allAssessments.filter((item) => Number(item.risk_probability) >= 50).length,
      color: DISTRIBUTION_COLORS[2],
    },
  ], [allAssessments]);

  const trendData = useMemo(() => {
    const trend = (items:{created_at:string; score:number}[]) => {
      const days = new Map<string,{total:number; count:number}>();
      for(const item of items){
        const date = new Date(item.created_at);
        if(Number.isNaN(date.getTime()) || !Number.isFinite(item.score)) continue;
        const key = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
        const v=days.get(key)||{total:0,count:0}; v.total+=item.score;v.count++;days.set(key,v);
      }
      return [...days.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,v])=>({date:formatDate(date),average:Number((v.total/v.count).toFixed(2))}));
    };
    return {
      diabetes:trend(allAssessments.map(a=>({created_at:a.created_at,score:Number(a.risk_probability)}))),
      xray:trend(patientAssessments.flatMap(r=>{const n=r.xray?xscore(r.xray):null;return r.xray&&n!==null?[{created_at:r.xray.created_at,score:n}]:[];}))
    };
  },[allAssessments,patientAssessments]);

  const stats = [
    {
      title: "Patients Monitored",
      value: loading ? "—" : monitored.toLocaleString(),
      change: `${patients.length} registered patients`,
      icon: Users,
      positive: true,
    },
    {
      title: "Diabetes Assessed",
      value: loading ? "—" : totalAssessments.toLocaleString(),
      change: `${positiveCount} positive model predictions`,
      icon: AlertTriangle,
      positive: false,
    },
    {
      title: "Chest X-ray Assessed",
      value: loading ? "—" : xrays.length.toLocaleString(),
      change: xavg === null ? "No available pneumonia scores" : `Avg. pneumonia score: ${xavg.toFixed(2)}%`,
      icon: Activity,
      positive: false,
    },
    {
      title: "Both Models Assessed",
      value: loading ? "—" : both.toLocaleString(),
      change: totalAssessments ? `Avg. diabetes probability: ${averageProbability.toFixed(2)}%` : "No diabetes scores available",
      icon: HeartPulse,
      positive: true,
    },
  ];

  return (
    <div className="min-h-screen bg-[#f7f9fc] p-4 text-slate-800 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-7">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600">
              <BrainCircuit size={17} />
              Healthcare Intelligence
            </div>
            <h1 className="text-3xl font-bold text-slate-900">Risk Analytics</h1>
            <p className="mt-2 text-sm text-slate-500">
              Review independent experimental diabetes and chest X-ray model outputs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
              <AlertTriangle size={18} />
              Experimental model estimates
            </div>
            <button
              onClick={() => void loadAnalytics(true)}
              disabled={refreshing || loading}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              {refreshing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <button onClick={() => void loadAnalytics(true)} className="font-semibold underline">
              Try again
            </button>
          </div>
        )}

        {historyWarning && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            {historyWarning}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((item) => (
            <div key={item.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">{item.title}</p>
                <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
                  <item.icon size={20} />
                </div>
              </div>
              <h2 className="mt-4 text-2xl font-bold text-slate-900">{item.value}</h2>
              <div className={`mt-2 flex items-center gap-1 text-xs font-medium ${item.positive ? "text-emerald-600" : "text-slate-500"}`}>
                {item.positive ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                {item.change}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Trend data={trendData.diabetes} title="Diabetes Probability Trend" description="Daily average of latest diabetes results per patient." color="#6366f1" gradient="diabetesFill"/>
          <Trend data={trendData.xray} title="Chest X-ray Pneumonia Score Trend" description="Daily average pneumonia-class model score; not clinical risk." color="#0d9488" gradient="xrayFill"/>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-slate-900">Diabetes Probability Distribution</h2>
          <div className="relative mt-3 h-[220px]">
            {totalAssessments > 0 && <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius={62} outerRadius={90} paddingAngle={4}>{distribution.map(item=><Cell key={item.name} fill={item.color}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer>}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-2xl font-bold">{totalAssessments}</span><span className="text-xs text-slate-500">Diabetes assessments</span></div>
          </div>
          <div className="space-y-3 border-t pt-4">{distribution.map(item=><div key={item.name} className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:item.color}}/>{item.name}</span><strong>{item.value}</strong></div>)}</div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-bold text-slate-900">Patient Risk Monitoring</h2>
              <p className="mt-1 text-xs text-slate-500">
                Latest saved result from each independent model. Missing data is not zero.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3">
                <Search size={16} className="text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search patients..."
                  className="w-full py-2 text-sm outline-none sm:w-44"
                />
              </div>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none"
              >
                <option value="All">All Patients</option>
                <option value="Assessed">Either model assessed</option>
                <option value="Both">Both models assessed</option>
                <option value="Xray">Chest X-ray assessed</option>
                <option value="Not assessed">Not assessed</option>
                <option value="Positive">Positive prediction</option>
                <option value="Negative">Negative prediction</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-4">Patient</th>
                  <th className="px-5 py-4">Age</th>
                  <th className="px-5 py-4">Condition</th>
                  <th className="px-5 py-4">Estimated Probability</th>
                  <th className="px-5 py-4">Model Prediction</th>
                  <th className="px-5 py-4">Last Assessed</th>
                  <th className="px-5 py-4">Chest X-ray Prediction</th>
                  <th className="px-5 py-4">X-ray Date</th>
                  <th className="px-5 py-4">Patient Status</th><th className="px-5 py-4">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="p-10 text-center text-slate-400">
                      <Loader2 className="mx-auto mb-2 animate-spin" size={22} />
                      Loading patient assessment history...
                    </td>
                  </tr>
                ) : latestPatientRows.map((row) => {
                  const { patient, assessment, xray, diabetesFailed, xrayFailed } = row;
                  return (<Fragment key={patient.id}><tr className="hover:bg-slate-50">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-800">{patient.name}</p>
                      <p className="mt-1 text-xs text-slate-400">{patient.id}</p>
                    </td>
                    <td className="px-5 py-4">{patient.age ?? "—"}</td>
                    <td className="px-5 py-4">{patient.condition || "Not specified"}</td>
                    <td className="px-5 py-4">
                      {assessment ? (
                        <div>
                          <p className="font-semibold text-slate-800">{Number(assessment.risk_probability).toFixed(2)}%</p>
                          <p className="text-xs text-slate-400">{probabilityBand(Number(assessment.risk_probability))}</p>
                        </div>
                      ) : <span className="text-slate-400">{diabetesFailed ? "Unavailable" : "Not assessed"}</span>}
                    </td>
                    <td className="px-5 py-4">
                      {assessment ? (
                        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${assessment.prediction === 1 ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>
                          {assessment.prediction === 1 ? "Positive (1)" : "Negative (0)"}
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{diabetesFailed ? "Unavailable" : "Not assessed"}</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-slate-600">{assessment ? formatDateTime(assessment.created_at) : "—"}</td>
                    <td className="px-5 py-4">{xray ? <div><p className="font-semibold">{xlabel(xray)}</p><p className="text-xs text-slate-500">{xscore(xray) === null ? "Score unavailable" : `Pneumonia score: ${xscore(xray)!.toFixed(2)}%`}</p></div> : <span className="text-slate-400">{xrayFailed ? "Unavailable" : "Not assessed"}</span>}</td>
                    <td className="px-5 py-4 text-slate-600">{xray ? formatDateTime(xray.created_at) : "—"}</td>
                    <td className="px-5 py-4">
                      <span className="flex items-center gap-1.5 text-xs text-slate-500">
                        <ShieldCheck size={15} />
                        {assessment || xray ? "AI results available" : diabetesFailed || xrayFailed ? "Data unavailable" : "No AI results"}
                      </span>
                    </td>
                    <td className="px-5 py-4"><button type="button" aria-expanded={expandedId===patient.id} onClick={()=>setExpandedId(expandedId===patient.id?null:patient.id)} className="whitespace-nowrap rounded-lg border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">{expandedId===patient.id?"Hide history":"View history"}</button></td>
                  </tr>
                  {expandedId===patient.id && <tr><td colSpan={10} className="p-4"><PatientHistory row={row}/></td></tr>}
                  </Fragment>);
                })}
                {!loading && latestPatientRows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-slate-400">
                      {error ? "Patient records could not be loaded." : "No matching patients found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
            Showing {latestPatientRows.length} of {patients.length} patient records
          </div>
        </div>

        <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <AlertTriangle className="shrink-0 text-amber-600" size={21} />
          <div>
            <h3 className="text-sm font-semibold text-amber-900">Experimental Model Disclaimer</h3>
            <p className="mt-1 text-xs leading-5 text-amber-800">
              These are independent experimental XGBoost and ResNet18 outputs. Diabetes training used a US CDC dataset. The chest X-ray model is not clinically validated.
              They are not validated clinical risk scores, do not establish a diagnosis, and must not be
              used for diagnosis, screening, treatment or patient-care decisions. X-ray scores are model outputs, not clinical probabilities. The summary table and population charts show the latest
              saved assessment per patient, not every historical assessment.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
