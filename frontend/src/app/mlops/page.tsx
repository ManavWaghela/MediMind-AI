"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  Activity, BrainCircuit, Database, RefreshCw, ShieldCheck,
  Loader2, AlertCircle, Layers, CheckCircle2, FlaskConical,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

type Log = { id: string; model_key: string; operation: string; duration_ms: number; status: string; created_at: string };
type Model = {
  id?: string;
  model_key: string;
  model_name: string;
  version: string;
  category?: string;
  framework?: string;
  algorithm?: string;
  dataset?: string;
  description?: string;
  training_info: Record<string, unknown>;
  evaluation_info: Record<string, unknown>;
  release_notes?: string;
  evaluated_at?: string;
  status: string;
  metrics: Record<string, unknown>;
};

const metricLabels: Record<string, string> = {
  accuracy: "Accuracy",
  precision: "Precision",
  recall: "Recall",
  f1_score: "F1 Score",
  roc_auc: "ROC-AUC",
  pr_auc: "PR-AUC",
};

function formatMetric(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value >= 0 && value <= 1
      ? `${(value * 100).toFixed(2)}%`
      : value.toLocaleString();
  }
  if (typeof value === "string") return value;
  return "—";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function normalizeModel(value: unknown): Model | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.model_key !== "string" || typeof row.model_name !== "string" ||
      typeof row.version !== "string" || typeof row.status !== "string") return null;
  const optional = (key: string) => typeof row[key] === "string" ? row[key] as string : undefined;
  return {
    id: optional("id"), model_key: row.model_key, model_name: row.model_name,
    version: row.version, status: row.status, category: optional("category"),
    framework: optional("framework"), algorithm: optional("algorithm"),
    dataset: optional("dataset"), description: optional("description"),
    training_info: asRecord(row.training_info), evaluation_info: asRecord(row.evaluation_info),
    release_notes: optional("release_notes"), evaluated_at: optional("evaluated_at"),
    metrics: row.metrics && typeof row.metrics === "object" && !Array.isArray(row.metrics)
      ? row.metrics as Record<string, unknown> : {},
  };
}

function statusStyle(status: string) {
  switch (status.toLowerCase()) {
    case "active": return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "candidate": return "bg-indigo-50 text-indigo-700 border-indigo-200";
    case "archived": return "bg-slate-100 text-slate-600 border-slate-200";
    default: return "bg-amber-50 text-amber-700 border-amber-200";
  }
}


type AlertConfig = { model_key:string; warning_latency_ms:number; critical_latency_ms:number; warning_failure_rate:number; critical_failure_rate:number; minimum_calls:number; enabled:boolean };
type AlertDraft = { warning_latency_ms:string; critical_latency_ms:string; warning_failure_rate:string; critical_failure_rate:string; minimum_calls:string; enabled:boolean };

function AlertThresholdEditor({configs, loading, refresh}:{configs:AlertConfig[]; loading:boolean; refresh:()=>Promise<void>}) {
  const [canEdit,setCanEdit]=useState(false);
  const [roleLoading,setRoleLoading]=useState(true);
  const [roleRefresh,setRoleRefresh]=useState(0);
  const [editing,setEditing]=useState<string|null>(null);
  const [draft,setDraft]=useState<AlertDraft|null>(null);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const [saveError,setSaveError]=useState("");
  const fields = [
    {key:"warning_latency_ms",label:"Warning latency (ms)",step:"any"},
    {key:"critical_latency_ms",label:"Critical latency (ms)",step:"any"},
    {key:"warning_failure_rate",label:"Warning failures (%)",step:"any"},
    {key:"critical_failure_rate",label:"Critical failures (%)",step:"any"},
    {key:"minimum_calls",label:"Minimum calls",step:"1"},
  ] as const;
  // Fetch the verified user from Supabase Auth; never use user-editable metadata.
  useEffect(()=>{
    const {data:{subscription}}=supabase.auth.onAuthStateChange(()=>{
      setCanEdit(false);
      setRoleLoading(true);
      setRoleRefresh(n=>n+1);
    });
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    let active=true;
    setCanEdit(false);
    setRoleLoading(true);
    supabase.auth.getUser().then(({data,error})=>{
      if(active){
        setCanEdit(!error && data.user?.app_metadata?.role==="admin");
        setRoleLoading(false);
      }
    }).catch(()=>{
      if(active){setCanEdit(false);setRoleLoading(false);}
    });
    return ()=>{active=false;};
  },[roleRefresh]);
  useEffect(()=>{
    if(!canEdit){setEditing(null);setDraft(null);setSaveError("");}
  },[canEdit]);
  function edit(c:AlertConfig){
    if(!canEdit)return;
    setEditing(c.model_key);
    setDraft({warning_latency_ms:String(c.warning_latency_ms),critical_latency_ms:String(c.critical_latency_ms),warning_failure_rate:String(c.warning_failure_rate),critical_failure_rate:String(c.critical_failure_rate),minimum_calls:String(c.minimum_calls),enabled:c.enabled});
    setMessage("");setSaveError("");
  }
  function cancel(){setEditing(null);setDraft(null);setSaveError("");}
  async function save(){
    if(!canEdit||!editing||!draft||saving)return;
    const keys=["warning_latency_ms","critical_latency_ms","warning_failure_rate","critical_failure_rate","minimum_calls"] as const;
    if(keys.some(k=>!draft[k].trim()||!Number.isFinite(Number(draft[k])))){setSaveError("Enter a valid number in every field.");return;}
    const payload={warning_latency_ms:Number(draft.warning_latency_ms),critical_latency_ms:Number(draft.critical_latency_ms),warning_failure_rate:Number(draft.warning_failure_rate),critical_failure_rate:Number(draft.critical_failure_rate),minimum_calls:Number(draft.minimum_calls),enabled:draft.enabled};
    if(payload.warning_latency_ms<0||payload.critical_latency_ms<=payload.warning_latency_ms){setSaveError("Critical latency must exceed warning latency (warning must be at least 0).");return;}
    if(payload.warning_failure_rate<0||payload.critical_failure_rate<payload.warning_failure_rate||payload.critical_failure_rate>100){setSaveError("Failure thresholds must be between 0 and 100, with critical at least warning.");return;}
    if(!Number.isSafeInteger(payload.minimum_calls)||payload.minimum_calls<1){setSaveError("Minimum calls must be a positive whole number.");return;}
    setSaving(true);setSaveError("");setMessage("");
    try{
      const {data,error}=await supabase.auth.getSession();
      if(error||!data.session?.access_token)throw new Error("Please sign in before saving.");
      const res=await fetch(`${API_URL}/api/model-health-config/${encodeURIComponent(editing)}`,{method:"PUT",headers:{Authorization:`Bearer ${data.session.access_token}`,"Content-Type":"application/json"},body:JSON.stringify(payload),cache:"no-store"});
      const body:unknown=await res.json().catch(()=>null);
      if(!res.ok){const detail=body&&typeof body==="object"&&"detail" in body?body.detail:null;throw new Error(typeof detail==="string"?detail:`Could not save thresholds (${res.status}).`);}
      if(!body||typeof body!=="object"||!("success" in body)||body.success!==true)throw new Error("Unexpected save response. Refresh and verify the stored values.");
      setEditing(null);setDraft(null);setMessage(`Saved thresholds for ${editing}.`);
      await refresh();
    }catch(e){setSaveError(e instanceof Error?e.message:"Could not save thresholds.");}
    finally{setSaving(false);}
  }
  return <div className="space-y-4 rounded-xl border border-slate-200 p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Configure alert thresholds</h3><p className="mt-1 text-xs text-slate-500">{canEdit?"Edit one model at a time. Values are saved to Supabase and applied on refresh.":"View saved model alert thresholds. Editing is restricted to administrators."}</p></div><span className={canEdit?"rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700":"rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600"}>{roleLoading?"Checking access…":canEdit?"Admin access":"Read-only access"}</span></div>
    {message&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
    {saveError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{saveError}</p>}
    <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead><tr className="text-slate-500">{["Model","Warning latency","Critical latency","Warning failures","Critical failures","Minimum calls","Enabled",...(canEdit?["Action"]:[])].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{configs.map(c=><tr key={c.model_key} className="border-t border-slate-100">{[c.model_key,`${c.warning_latency_ms} ms`,`${c.critical_latency_ms} ms`,`${c.warning_failure_rate}%`,`${c.critical_failure_rate}%`,c.minimum_calls,c.enabled?"Yes":"No"].map((v,i)=><td key={i} className="p-2">{v}</td>)}{canEdit&&<td className="p-2"><button type="button" disabled={saving} onClick={()=>edit(c)} className="font-semibold text-indigo-600 hover:underline disabled:opacity-50">Edit</button></td>}</tr>)}</tbody></table>{!loading&&!configs.length&&<p className="mt-3 text-sm text-slate-500">No saved configuration available.</p>}</div>
    {canEdit&&editing&&draft&&<form onSubmit={e=>{e.preventDefault();void save();}} className="space-y-4 rounded-xl bg-slate-50 p-4">
      <h4 className="break-all font-semibold">Editing: {editing}</h4>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map(f=><label key={f.key} className="text-sm text-slate-600">{f.label}<input type="number" required min="0" max={f.key.includes("failure")?100:undefined} step={f.step} value={draft[f.key]} disabled={saving} onChange={e=>setDraft(d=>d?{...d,[f.key]:e.target.value}:d)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900 disabled:opacity-50"/></label>)}</div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} disabled={saving} onChange={e=>setDraft(d=>d?{...d,enabled:e.target.checked}:d)}/> Enable monitoring</label>
      <div className="flex gap-2"><button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving?"Saving...":"Save thresholds"}</button><button type="button" disabled={saving} onClick={cancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50">Cancel</button></div>
    </form>}
  </div>;
}

export default function MLOpsPage() {
  const [models, setModels] = useState<Model[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const [monitorError, setMonitorError] = useState("");
  const [monitorLoading, setMonitorLoading] = useState(false);
  const loadLogs = useCallback(async (signal?: AbortSignal) => {
    setMonitorLoading(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session?.access_token) throw new Error("Please sign in to view monitoring.");
      const res = await fetch(`${API_URL}/api/inference-monitoring`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` }, cache: "no-store", signal
      });
      if (!res.ok) throw new Error(`Monitoring API unavailable (${res.status}).`);
      const payload: unknown = await res.json();
      const rows = Array.isArray(payload) ? payload : (payload as {logs?: unknown[]})?.logs;
      if (!Array.isArray(rows)) throw new Error("Unexpected monitoring response.");
      if (signal?.aborted) return;
      setLogs(rows.filter((r): r is Log => r && typeof r.id === "string" && typeof r.model_key === "string" && typeof r.operation === "string" && typeof r.duration_ms === "number" && Number.isFinite(r.duration_ms) && typeof r.status === "string" && typeof r.created_at === "string"));
      setMonitorError("");
    } catch (e) {
      if (!signal?.aborted) setMonitorError(e instanceof Error ? e.message : "Monitoring unavailable.");
    } finally { if (!signal?.aborted) setMonitorLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void loadLogs(controller.signal);
    const timer = setInterval(() => void loadLogs(controller.signal), 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [loadLogs]);

  type Performance = {model_key:string; total_operations:number; avg_latency_ms:number; min_latency_ms:number; max_latency_ms:number; p95_latency_ms:number; successful:number; failed:number; success_rate_percent:number};
  const [performance, setPerformance] = useState<Performance[]>([]);
  const [perfError, setPerfError] = useState("");
  const [perfLoading, setPerfLoading] = useState(true);
  const loadPerformance = useCallback(async (signal?: AbortSignal) => {
    try {
      const {data,error} = await supabase.auth.getSession();
      if(error || !data.session?.access_token) throw new Error("Please sign in to view analytics.");
      const res = await fetch(`${API_URL}/api/inference-performance`,{headers:{Authorization:`Bearer ${data.session.access_token}`},cache:"no-store",signal});
      if(!res.ok) throw new Error(`Analytics unavailable (${res.status}).`);
      const payload = await res.json();
      if(!Array.isArray(payload.performance)) throw new Error("Unexpected analytics response.");
      const rows = payload.performance.map((r: Record<string,unknown>) => {
        const n = (v: unknown) => typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
        return {model_key:r.model_key,total_operations:n(r.total_operations),avg_latency_ms:n(r.avg_latency_ms),min_latency_ms:n(r.min_latency_ms),max_latency_ms:n(r.max_latency_ms),p95_latency_ms:n(r.p95_latency_ms),successful:n(r.successful),failed:n(r.failed),success_rate_percent:n(r.success_rate_percent)};
      });
      if(rows.some((r:Performance)=>typeof r.model_key!=="string" || Object.entries(r).some(([k,v])=>k!=="model_key" && (typeof v!=="number" || !Number.isFinite(v))))) throw new Error("Invalid analytics metrics.");
      if(!signal?.aborted){setPerformance(rows);setPerfError("");}
    } catch(e){if(!signal?.aborted){setPerformance([]);setPerfError(e instanceof Error?e.message:"Analytics unavailable.");}}
    finally{if(!signal?.aborted)setPerfLoading(false);}
  },[]);
  useEffect(()=>{const c=new AbortController();void loadPerformance(c.signal);const t=setInterval(()=>void loadPerformance(c.signal),30000);return()=>{c.abort();clearInterval(t);};},[loadPerformance]);
  const maxLatency = Math.max(1,...performance.map(r=>r.avg_latency_ms));
  const ms = (n:number)=>n.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+" ms";

  // Persistent thresholds loaded from the authenticated backend.
  type HealthConfig = { model_key:string; warning_latency_ms:number; critical_latency_ms:number; warning_failure_rate:number; critical_failure_rate:number; minimum_calls:number; enabled:boolean };
  const [configs,setConfigs]=useState<HealthConfig[]>([]);
  const [configError,setConfigError]=useState("");
  const [configLoading,setConfigLoading]=useState(true);
  const loadConfig=useCallback(async(signal?:AbortSignal)=>{
    try {
      const {data,error}=await supabase.auth.getSession();
      if(error || !data.session?.access_token) throw new Error("Please sign in to view health configuration.");
      const res=await fetch(`${API_URL}/api/model-health-config`,{headers:{Authorization:`Bearer ${data.session.access_token}`},cache:"no-store",signal});
      if(!res.ok) throw new Error(`Configuration unavailable (${res.status}).`);
      const payload=await res.json();
      if(!Array.isArray(payload.configs)) throw new Error("Unexpected configuration response.");
      const number=(v:unknown)=>typeof v==="number"?v:typeof v==="string" && v.trim()?Number(v):NaN;
      const rows=payload.configs.map((r:Record<string,unknown>)=>({model_key:r.model_key,warning_latency_ms:number(r.warning_latency_ms),critical_latency_ms:number(r.critical_latency_ms),warning_failure_rate:number(r.warning_failure_rate),critical_failure_rate:number(r.critical_failure_rate),minimum_calls:number(r.minimum_calls),enabled:r.enabled}));
      if(rows.some((r:HealthConfig)=>typeof r.model_key!=="string" || typeof r.enabled!=="boolean" || ![r.warning_latency_ms,r.critical_latency_ms,r.warning_failure_rate,r.critical_failure_rate,r.minimum_calls].every(Number.isFinite) || r.warning_latency_ms<0 || r.critical_latency_ms<=r.warning_latency_ms || r.warning_failure_rate<0 || r.critical_failure_rate<r.warning_failure_rate || r.critical_failure_rate>100 || r.minimum_calls<1)) throw new Error("Invalid health configuration.");
      if(!signal?.aborted){setConfigs(rows);setConfigError("");}
    } catch(e){if(!signal?.aborted){setConfigs([]);setConfigError(e instanceof Error?e.message:"Configuration unavailable.");}}
    finally{if(!signal?.aborted)setConfigLoading(false);}
  },[]);
  useEffect(()=>{const c=new AbortController();void loadConfig(c.signal);const t=setInterval(()=>void loadConfig(c.signal),30000);return()=>{c.abort();clearInterval(t);};},[loadConfig]);
  const [healthNow,setHealthNow]=useState(0);
  useEffect(()=>{const update=()=>setHealthNow(Date.now());update();const timer=setInterval(update,30000);return()=>clearInterval(timer);},[]);
  const staleAfter=24*60*60*1000;
  const healthRows=Array.from(new Set([...configs.map(c=>c.model_key),...models.map(m=>m.model_key),...logs.map(l=>l.model_key)])).map(key=>{
    const rows=logs.filter(l=>l.model_key===key);
    const config=configs.find(c=>c.model_key===key);
    const limits=config?{warning:config.warning_latency_ms,critical:config.critical_latency_ms}:undefined;
    const avg=rows.length?rows.reduce((a,l)=>a+l.duration_ms,0)/rows.length:null;
    const failureRate=rows.length?rows.filter(l=>l.status==='error').length/rows.length*100:null;
    const last=rows.reduce((a,l)=>Math.max(a,Date.parse(l.created_at)||0),0);
    let status='Insufficient data';
    const reasons:string[]=[];
    if(configLoading) reasons.push('Loading saved thresholds');
    else if(configError) reasons.push('Configuration unavailable');
    else if(monitorError) reasons.push('Monitoring unavailable');
    else if(!config) reasons.push('No saved configuration');
    else if(!config.enabled) reasons.push('Monitoring disabled');
    else if(!rows.length) reasons.push('No recorded operations');
    else if(!healthNow || !last || healthNow-last>staleAfter) reasons.push('No recent activity (24h)');
    else if(rows.length<config.minimum_calls) reasons.push(`At least ${config.minimum_calls} calls required`);
    else {
      if(failureRate!==null && failureRate>0 && failureRate>=config.critical_failure_rate){status='Critical';reasons.push('Failure rate at or above critical threshold');}
      else if(failureRate!==null && failureRate>0 && failureRate>=config.warning_failure_rate){status='Warning';reasons.push('Failure rate at or above warning threshold');}
      if(avg!==null && avg>=config.critical_latency_ms){status='Critical';reasons.push('Average latency at or above critical threshold');}
      else if(avg!==null && avg>=config.warning_latency_ms){if(status!=='Critical')status='Warning';reasons.push('Average latency at or above warning threshold');}
      if(!reasons.length){status='Healthy';reasons.push('Within saved operational thresholds');}
    }
    return {key,rows,limits,config,avg,failureRate,status,reasons};
  });
  const healthCounts=['Healthy','Warning','Critical','Insufficient data'].map(status=>({status,count:healthRows.filter(r=>r.status===status).length}));
  const healthStyle=(status:string)=>status==='Healthy'?'bg-emerald-50 text-emerald-700':status==='Critical'?'bg-red-50 text-red-700':status==='Warning'?'bg-amber-50 text-amber-700':'bg-slate-100 text-slate-600';

  const successes = logs.filter(l => l.status === "success").length;
  const failures = logs.filter(l => l.status === "error").length;
  const avg = (rows: Log[]) => rows.length ? (rows.reduce((sum, r) => sum + r.duration_ms, 0) / rows.length).toFixed(2) + " ms" : "—";
  const groups = Object.entries(logs.reduce<Record<string, Log[]>>((acc, l) => { (acc[l.model_key] ||= []).push(l); return acc; }, {}));


  const loadModels = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data.session?.access_token) {
        throw new Error("Please sign in to access the model registry.");
      }
      const response = await fetch(`${API_URL}/api/model-registry`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        cache: "no-store",
        signal,
      });
      const payload: unknown = await response.json();
      if (signal?.aborted) return;
      const body = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
      if (!response.ok) {
        throw new Error(typeof body.detail === "string" ? body.detail : `Registry request failed (${response.status}).`);
      }
      const rows = Array.isArray(payload) ? payload : body.models;
      if (!Array.isArray(rows)) throw new Error("Unexpected API response: expected a models array.");
      const parsed = rows.map(normalizeModel);
      if (parsed.some(model => model === null)) {
        throw new Error("Unexpected model fields in API response. Check the registry schema.");
      }
      setModels(parsed as Model[]);
      setLastUpdated(new Date());
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : "Could not connect to FastAPI.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadModels(controller.signal);
    return () => controller.abort();
  }, [loadModels]);

  const families = new Set(models.map(model => model.model_key)).size;
  const active = models.filter(model => model.status.toLowerCase() === "active").length;
  const experimental = models.filter(model => model.status.toLowerCase() === "experimental").length;

  const modelId = (m: Model) => m.id || `${m.model_key}::${m.version}`;
  const left = models.find(m => modelId(m) === leftId) || models.find(m => m.model_key === "diabetes_xgboost") || models[0];
  const right = models.find(m => modelId(m) === rightId) || models.find(m => m.model_key === "chest_xray_resnet18") || models[1];
  const evaluation = (m?: Model) => {
    if (!m) return {} as Record<string, unknown>;
    const source = { ...m.metrics, ...m.evaluation_info };
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
      const normalized = key === "test_accuracy" ? "accuracy" : key === "f1" ? "f1_score" : key;
      if (typeof value === "number" && Number.isFinite(value)) out[normalized] = value;
    }
    return out;
  };
  const leftMetrics = evaluation(left);
  const rightMetrics = evaluation(right);
  const commonMetrics = Object.keys(leftMetrics).filter(key => typeof rightMetrics[key] === "number");

  const stats = [
    { label: "Registered versions", value: models.length, icon: Database },
    { label: "Model families", value: families, icon: Layers },
    { label: "Experimental", value: experimental, icon: FlaskConical },
    { label: "Active", value: active, icon: CheckCircle2 },
  ];

  return (
    <main className="min-h-screen bg-[#f7f9fc] p-4 text-slate-800 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-7">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600">
              <Activity size={16} /> AI Operations
            </div>
            <h1 className="text-3xl font-bold text-slate-900">MLOps Dashboard</h1>
            <p className="mt-2 text-sm text-slate-500">Monitor registered AI model versions and recorded evaluation metrics.</p>
          </div>
          <button type="button" disabled={loading} onClick={() => void loadModels()}
            className="flex w-fit items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50">
            <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
            {loading ? "Loading..." : "Refresh Models"}
          </button>
        </header>

        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <ShieldCheck size={18} className="shrink-0" />
          Authenticated, read-only model registry. All registered medical models remain experimental unless explicitly marked otherwise.
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="text-lg font-bold text-slate-900">Live Inference Monitoring</h2><p className="text-xs text-slate-500">Latest 100 recorded operations · refreshes every 30 seconds</p></div>
            <button type="button" disabled={monitorLoading} onClick={() => void loadLogs()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Refresh</button>
          </div>
          {monitorError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{monitorError}</p>}
          {!monitorError && <>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              {[["Recorded operations", logs.length], ["Average duration", avg(logs)], ["Successful", successes], ["Failed", failures], ["Success rate", logs.length ? (successes/logs.length*100).toFixed(1)+"%" : "—"]].map(([label,value]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-2xl font-bold text-slate-900">{value}</p></div>)}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="mb-4 font-semibold">Model-wise performance</h3>
              {!groups.length ? <p className="text-sm text-slate-500">No recorded operations.</p> : groups.map(([key,rows]) => <div key={key} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 py-3 text-sm"><span>{key}</span><span>{rows.length} operations · {avg(rows)} · {rows.filter(r=>r.status==="success").length} successful</span></div>)}
            </div>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="mb-4 font-semibold">Recent AI activity</h3>
              <table className="w-full text-left text-sm"><thead><tr className="text-slate-500"><th className="p-2">Model</th><th className="p-2">Operation</th><th className="p-2">Duration</th><th className="p-2">Status</th><th className="p-2">Time</th></tr></thead><tbody>{logs.map(l=><tr key={l.id} className="border-t border-slate-100"><td className="p-2">{l.model_key}</td><td className="p-2">{l.operation}</td><td className="p-2">{l.duration_ms.toFixed(2)} ms</td><td className="p-2">{l.status}</td><td className="p-2">{new Date(l.created_at).toLocaleString()}</td></tr>)}</tbody></table>
              {!logs.length && <p className="py-4 text-sm text-slate-500">No activity recorded yet.</p>}
            </div>
            <p className="text-xs text-slate-500">Operational metrics describe logged requests only. They do not measure diagnostic accuracy or clinical safety.</p>
          </>}
        </section>


        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">AI Performance Analytics</h2><p className="text-xs text-slate-500">All recorded operations · database aggregates · refreshes every 30 seconds</p></div><button type="button" onClick={()=>void loadPerformance()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Refresh analytics</button></div>
          {perfError ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{perfError}</p> : perfLoading ? <p className="text-sm text-slate-500">Loading analytics...</p> : !performance.length ? <p className="text-sm text-slate-500">No performance records yet.</p> : <>
            <div className="grid gap-4 sm:grid-cols-3">
              {[["Total recorded operations",performance.reduce((a,r)=>a+r.total_operations,0)],["Model families",performance.length],["Slowest average model",performance.reduce((a,b)=>a.avg_latency_ms>=b.avg_latency_ms?a:b).model_key]].map(([k,v])=><div key={k} className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">{k}</p><p className="mt-2 break-all text-lg font-bold text-slate-900">{v}</p></div>)}
            </div>
            <h3 className="font-semibold">Average inference latency</h3>
            {performance.map(r=><div key={r.model_key} className="space-y-2"><div className="flex justify-between gap-2 text-sm"><span className="break-all">{r.model_key}</span><strong>{ms(r.avg_latency_ms)}</strong></div><div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{width:`${r.avg_latency_ms/maxLatency*100}%`}} /></div></div>)}
            <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead><tr className="text-slate-500">{["Model","Calls","Avg","Min","Max","P95","Success","Failed","Success rate"].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{performance.map(r=><tr key={r.model_key} className="border-t border-slate-100">{[r.model_key,r.total_operations,ms(r.avg_latency_ms),ms(r.min_latency_ms),ms(r.max_latency_ms),ms(r.p95_latency_ms),r.successful,r.failed,r.success_rate_percent.toFixed(2)+"%"].map((v,i)=><td key={i} className="p-2">{v}</td>)}</tr>)}</tbody></table></div>
            <p className="text-xs text-slate-500">All-time recorded telemetry, not clinical accuracy. P95 is descriptive and may be unstable with few calls. Failed operations may have shorter durations.</p>
          </>}
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Model Health &amp; Alerts</h2><p className="text-xs text-slate-500">Latest 100 recorded operations · rolling sample · updates every 30 seconds</p></div><button type="button" onClick={()=>void loadLogs()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Refresh health</button></div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{healthCounts.map(({status,count})=><div key={status} className="rounded-xl bg-slate-50 p-4"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${healthStyle(status)}`}>{status}</span><p className="mt-3 text-2xl font-bold">{count}</p></div>)}</div>
          {monitorError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">Health unavailable: {monitorError}</p>}
          <div className="space-y-3">{healthRows.map(r=><article key={r.key} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="break-all font-semibold">{r.key}</h3><span className={`rounded-full px-3 py-1 text-xs font-semibold ${healthStyle(r.status)}`}>{r.status}</span></div><div className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4"><div><p className="text-xs text-slate-500">Recorded calls</p><strong>{r.rows.length}</strong></div><div><p className="text-xs text-slate-500">Average latency</p><strong>{r.avg===null?'—':r.avg.toFixed(2)+' ms'}</strong></div><div><p className="text-xs text-slate-500">Failure rate</p><strong>{r.failureRate===null?'—':r.failureRate.toFixed(1)+'%'}</strong></div><div><p className="text-xs text-slate-500">Latency thresholds</p><strong>{r.limits?`${r.limits.warning} / ${r.limits.critical} ms`:'Not configured'}</strong></div></div><p className="mt-3 text-sm text-slate-500">{r.reasons.join(' · ')}</p></article>)}</div>
          {configError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{configError}</p>}
          <AlertThresholdEditor configs={configs} loading={configLoading} refresh={loadConfig}/>
          <p className="text-xs text-slate-500">Prototype thresholds are illustrative, not service-level objectives. Each model uses its saved minimum call count; activity within 24 hours is required. This does not assess diagnostic accuracy or clinical safety and does not send notifications.</p>
        </section>

        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={19} className="shrink-0" />
            <span className="flex-1">{error}</span>
            <button type="button" onClick={() => void loadModels()} className="font-semibold underline">Retry</button>
          </div>
        )}

        {!loading && !error && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {stats.map(({ label, value, icon: Icon }) => (
                <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-500">{label}</p>
                    <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600"><Icon size={19} /></div>
                  </div>
                  <h2 className="mt-4 text-2xl font-bold text-slate-900">{value}</h2>
                </div>
              ))}
            </div>

            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">Compare registered model versions</h2>
              <p className="text-sm text-slate-500">Select two registry entries. Only shared recorded numeric metrics are compared; different datasets or tasks do not imply a better clinical model.</p>
              {models.length >= 2 && left && right ? <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[{label:"First version", value:modelId(left), change:setLeftId},{label:"Second version",value:modelId(right),change:setRightId}].map(({label,value,change}) => <label key={label} className="text-sm text-slate-600">{label}<select value={value} onChange={e=>change(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-slate-900">{models.map(m=><option key={modelId(m)} value={modelId(m)}>{m.model_name} · {m.version}</option>)}</select></label>)}
                </div>
                {commonMetrics.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="text-slate-500"><th className="p-2">Metric</th><th className="p-2">{left.model_name}</th><th className="p-2">{right.model_name}</th></tr></thead><tbody>{commonMetrics.map(key=><tr key={key} className="border-t border-slate-100"><td className="p-2">{metricLabels[key] || key.replace(/_/g," ")}</td><td className="p-2">{formatMetric(leftMetrics[key])}</td><td className="p-2">{formatMetric(rightMetrics[key])}</td></tr>)}</tbody></table></div> : <p className="text-sm text-slate-500">No shared numeric metrics recorded.</p>}
              </> : <p className="text-sm text-slate-500">Register at least two versions to compare.</p>}
            </section>

            <section>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900">Model Registry</h2>
                {lastUpdated && <span className="text-xs text-slate-500">Last refreshed: {lastUpdated.toLocaleTimeString()}</span>}
              </div>
              {models.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">No registered models returned. Check the registry data and access policy.</div>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {models.map(model => (
                    <article key={model.id || `${model.model_key}-${model.version}`} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="rounded-xl bg-indigo-50 p-3 text-indigo-600"><BrainCircuit size={22} /></div>
                          <div className="min-w-0">
                            <h3 className="break-words font-bold text-slate-900">{model.model_name}</h3>
                            <p className="mt-1 break-all text-xs text-slate-400">{model.model_key}</p>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle(model.status)}`}>{model.status}</span>
                      </div>
                      <div className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                        <div><p className="text-xs text-slate-400">Version</p><p className="mt-1 break-words font-semibold">{model.version}</p></div>
                        <div><p className="text-xs text-slate-400">Framework</p><p className="mt-1 break-words font-semibold">{model.framework || "—"}</p></div>
                        <div><p className="text-xs text-slate-400">Category</p><p className="mt-1 break-words font-semibold">{model.category || "—"}</p></div>
                      </div>
                      {model.algorithm && <p className="mt-4 text-sm text-slate-600"><span className="font-semibold">Algorithm:</span> {model.algorithm}</p>}
                      {model.dataset && <p className="mt-2 text-sm text-slate-600"><span className="font-semibold">Dataset:</span> {model.dataset}</p>}
                      {model.description && <p className="mt-2 text-sm leading-6 text-slate-500">{model.description}</p>}
                      {(Object.keys(model.training_info).length > 0 || Object.keys(model.evaluation_info).length > 0 || model.release_notes) && <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
                        {Object.keys(model.training_info).length > 0 && <div><h4 className="mb-2 text-sm font-semibold text-slate-900">Training metadata</h4><dl className="space-y-2">{Object.entries(model.training_info).map(([key,value])=><div key={key} className="flex flex-wrap justify-between gap-2 text-sm"><dt className="text-slate-500">{key.replace(/_/g," ")}</dt><dd className="text-right font-medium">{typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}</dd></div>)}</dl></div>}
                        {Object.keys(model.evaluation_info).length > 0 && <div><h4 className="mb-2 text-sm font-semibold text-slate-900">Evaluation metadata</h4><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(model.evaluation_info).map(([key,value])=><div key={key} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{metricLabels[key] || key.replace(/_/g," ")}</p><p className="mt-1 text-lg font-bold text-slate-900">{formatMetric(value)}</p></div>)}</div></div>}
                        {model.release_notes && <p className="text-sm text-slate-600"><span className="font-semibold">Release notes:</span> {model.release_notes}</p>}
                        {model.evaluated_at && <p className="text-xs text-slate-500">Evaluated: {new Date(model.evaluated_at).toLocaleDateString()}</p>}
                      </div>}
                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <h4 className="mb-3 text-sm font-semibold text-slate-900">Recorded evaluation metrics</h4>
                        {Object.keys(model.metrics).length ? (
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {Object.entries(model.metrics).map(([key, value]) => (
                              <div key={key} className="rounded-xl bg-slate-50 p-3">
                                <p className="text-xs text-slate-500">{metricLabels[key] || key.replace(/_/g, " ")}</p>
                                <p className="mt-1 text-lg font-bold text-slate-900">{formatMetric(value)}</p>
                              </div>
                            ))}
                          </div>
                        ) : <p className="text-sm text-slate-400">No evaluation metrics registered.</p>}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
              Metrics are historical values recorded in the registry, not live model health or evidence of clinical validation. Registry versions are labels; artifact integrity and deployment status are not verified by this page.
            </div>
          </>
        )}
        {loading && !models.length && <div role="status" className="flex min-h-48 items-center justify-center gap-2 text-sm text-indigo-600"><Loader2 size={20} className="animate-spin" />Loading registered models...</div>}
      </div>
    </main>
  );
}
