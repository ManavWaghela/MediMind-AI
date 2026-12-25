
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search, Plus, Users, UserRound, Phone, Mail,
  MoreHorizontal, Pencil, Trash2, Eye, X,
  ChevronLeft, ChevronRight, Activity, CalendarDays,
  Filter, HeartPulse, FileText, Loader2, RefreshCw
} from "lucide-react";

const API_URL = "http://127.0.0.1:8000";

type Patient = {
  id: string;
  name: string;
  age: number;
  gender: string;
  phone: string;
  email: string;
  condition: string;
  status: string;
  joined: string;
};

type PatientReport = {
  id: string;
  filename: string;
  pages_processed: number;
  created_at: string;
  patient_id: string;
  category: string;
};

type DiabetesAssessment = {
  id: string;
  prediction: number;
  risk_probability: number;
  threshold: number;
  model: string;
  created_at: string;
};

type ChestXrayAssessment = {
  id: string;
  filename: string;
  prediction: "NORMAL" | "PNEUMONIA";
  confidence: number;
  normal_probability: number;
  pneumonia_probability: number;
  model: string;
  note?: string;
  created_at: string;
  image_url?: string | null;
};

type PatientAppointment = {
  id: string;
  doctor: string;
  appointment_type: string;
  appointment_date: string;
  appointment_time: string;
  status: "Scheduled" | "Completed" | "Cancelled";
};

const initialPatients: Patient[] = [];

const emptyForm = {
  name: "",
  age: "",
  gender: "Male",
  phone: "",
  email: "",
  condition: "",
};

export default function PatientsPage() {
  const [patients, setPatients] = useState<Patient[]>(initialPatients);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [selected, setSelected] = useState<Patient | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const [patientReports, setPatientReports] = useState<PatientReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState("");
  const [patientAppointments, setPatientAppointments] = useState<PatientAppointment[]>([]);
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);
  const [appointmentsError, setAppointmentsError] = useState("");
  const [diabetesAssessments, setDiabetesAssessments] = useState<DiabetesAssessment[]>([]);
  const [assessmentsLoading, setAssessmentsLoading] = useState(false);
  const [assessmentsError, setAssessmentsError] = useState("");
  const [chestXrayAssessments, setChestXrayAssessments] = useState<ChestXrayAssessment[]>([]);
  const [chestXrayLoading, setChestXrayLoading] = useState(false);
  const [chestXrayError, setChestXrayError] = useState("");
  const [chestXrayUploading, setChestXrayUploading] = useState(false);
  const [selectedChestXrayFile, setSelectedChestXrayFile] = useState<File | null>(null);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    setPageError("");
    try {
      const response = await fetch(`${API_URL}/api/patients`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not load patients.");
      const mapped: Patient[] = (data.patients || []).map((item: any) => ({
        id: item.id,
        name: item.name,
        age: item.age,
        gender: item.gender || "Not specified",
        phone: item.phone || "",
        email: item.email || "",
        condition: item.condition || "",
        status: item.status || "Stable",
        joined: item.created_at
          ? new Date(item.created_at).toLocaleDateString("en-IN", {
              day: "2-digit", month: "short", year: "numeric"
            })
          : "—",
      }));
      setPatients(mapped);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to load patients.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  async function openPatientProfile(patient: Patient) {
    setSelected(patient);
    setPatientReports([]);
    setReportsError("");
    setReportsLoading(true);
    setAppointmentsLoading(true);
    setPatientAppointments([]);
    setAppointmentsError("");
    setDiabetesAssessments([]);
    setAssessmentsError("");
    setAssessmentsLoading(true);
    setChestXrayAssessments([]);
    setChestXrayError("");
    setChestXrayLoading(true);
    try {
      const [reportResponse, appointmentResponse, assessmentResponse, chestXrayResponse] = await Promise.all([
        fetch(`${API_URL}/api/patients/${patient.id}/medical-reports`),
        fetch(`${API_URL}/api/patients/${patient.id}/appointments`),
        fetch(`${API_URL}/api/patients/${patient.id}/diabetes-assessments`),
        fetch(`${API_URL}/api/patients/${patient.id}/chest-xray-assessments`),
      ]);
      const [reportData, appointmentData, assessmentData, chestXrayData] = await Promise.all([
        reportResponse.json(),
        appointmentResponse.json(),
        assessmentResponse.json(),
        chestXrayResponse.json(),
      ]);
      if (!reportResponse.ok) throw new Error(reportData.detail || "Could not load patient reports.");
      if (!appointmentResponse.ok) throw new Error(appointmentData.detail || "Could not load patient appointments.");
      if (!assessmentResponse.ok) throw new Error(assessmentData.detail || "Could not load diabetes assessment history.");
      if (!chestXrayResponse.ok) throw new Error(chestXrayData.detail || "Could not load chest X-ray history.");
      setPatientReports(reportData.reports || []);
      setPatientAppointments(appointmentData.appointments || []);
      setDiabetesAssessments(assessmentData.assessments || []);
      setChestXrayAssessments(chestXrayData.assessments || []);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load patient history.";
      setReportsError(message);
      setAppointmentsError(message);
      setAssessmentsError(message);
      setChestXrayError(message);
    } finally {
      setReportsLoading(false);
      setAppointmentsLoading(false);
      setAssessmentsLoading(false);
      setChestXrayLoading(false);
    }
  }

  async function uploadChestXray() {
    if (!selected || !selectedChestXrayFile) {
      setChestXrayError("Please choose a chest X-ray image first.");
      return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/bmp", "image/webp"];
    if (!allowedTypes.includes(selectedChestXrayFile.type)) {
      setChestXrayError("Please upload a JPEG, PNG, BMP, or WEBP image.");
      return;
    }
    if (selectedChestXrayFile.size > 10 * 1024 * 1024) {
      setChestXrayError("The image must be 10 MB or smaller.");
      return;
    }

    setChestXrayUploading(true);
    setChestXrayError("");
    try {
      const body = new FormData();
      body.append("file", selectedChestXrayFile);
      const response = await fetch(
        `${API_URL}/api/patients/${selected.id}/chest-xray-assessments`,
        { method: "POST", body }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not analyze and save the chest X-ray.");
      }
      setSelectedChestXrayFile(null);
      await openPatientProfile(selected);
    } catch (error) {
      setChestXrayError(error instanceof Error ? error.message : "Chest X-ray analysis failed.");
    } finally {
      setChestXrayUploading(false);
    }
  }

  const filteredPatients = useMemo(() => {
    return patients.filter((p) => {
      const matchesSearch =
        `${p.name} ${p.id} ${p.phone} ${p.condition}`
          .toLowerCase()
          .includes(search.toLowerCase());

      const matchesFilter =
        filter === "All" || p.status === filter;

      return matchesSearch && matchesFilter;
    });
  }, [patients, search, filter]);

  function openAdd() {
    setEditing(null);
    setForm(emptyForm);
    setShowForm(true);
  }

  function openEdit(patient: Patient) {
    setEditing(patient);
    setForm({
      name: patient.name,
      age: String(patient.age),
      gender: patient.gender,
      phone: patient.phone,
      email: patient.email,
      condition: patient.condition,
    });
    setShowForm(true);
    setMenuId(null);
  }

  async function savePatient(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setPageError("");
    const data = {
      name: form.name.trim(),
      age: Number(form.age),
      gender: form.gender,
      phone: form.phone.trim(),
      email: form.email.trim(),
      condition: form.condition.trim(),
    };
    try {
      const response = await fetch(
        editing ? `${API_URL}/api/patients/${editing.id}` : `${API_URL}/api/patients`,
        {
          method: editing ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Could not save patient.");
      await loadPatients();
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to save patient.");
    } finally {
      setSaving(false);
    }
  }

  async function deletePatient(id: string) {
    if (!window.confirm("Delete this patient record? Linked reports will remain but become unlinked.")) return;
    setPageError("");
    try {
      const response = await fetch(`${API_URL}/api/patients/${id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not delete patient.");
      setMenuId(null);
      setSelected(null);
      await loadPatients();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to delete patient.");
    }
  }

  const stats = [
    { label: "Total Patients", value: patients.length, icon: Users, color: "blue" },
    { label: "Stable Patients", value: patients.filter(p => p.status === "Stable").length, icon: HeartPulse, color: "emerald" },
    { label: "Under Review", value: patients.filter(p => p.status === "Under Review").length, icon: Activity, color: "amber" },
    { label: "Need Attention", value: patients.filter(p => p.status === "Attention").length, icon: CalendarDays, color: "rose" },
  ];

  return (
    <main className="min-h-screen bg-[#f7f9fc] text-slate-800">
      <div className="mx-auto max-w-[1500px] space-y-7 p-5 md:p-8">

        <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm text-blue-600">Healthcare / Patients</p>
            <h1 className="mt-2 text-3xl font-bold text-slate-900">Patient Management</h1>
            <p className="mt-2 text-sm text-slate-500">
              Manage patient profiles and medical information.
            </p>
          </div>

          <button onClick={openAdd}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700">
            <Plus size={18} /> Add New Patient
          </button>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => {
            const Icon = stat.icon;
            const colors: Record<string, string> = {
              blue: "bg-blue-50 text-blue-600",
              emerald: "bg-emerald-50 text-emerald-600",
              amber: "bg-amber-50 text-amber-600",
              rose: "bg-rose-50 text-rose-600",
            };

            return (
              <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${colors[stat.color]}`}>
                  <Icon size={21} />
                </div>
                <p className="mt-4 text-sm text-slate-500">{stat.label}</p>
                <p className="mt-1 text-3xl font-bold text-slate-900">{stat.value}</p>
              </div>
            );
          })}
        </section>

        {pageError && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p>{pageError} Check that the backend is running at {API_URL}.</p>
            <button onClick={loadPatients} className="shrink-0 font-semibold underline">Retry</button>
          </div>
        )}

        <section className="overflow-visible rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 md:flex-row md:items-center">
            <div>
              <h2 className="font-bold text-slate-900">All Patients</h2>
              <p className="mt-1 text-xs text-slate-400">
                {filteredPatients.length} patient records found
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5">
                <Search size={17} className="text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search patients..."
                  className="w-full bg-transparent text-sm outline-none sm:w-48"
                />
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3">
                <Filter size={16} className="text-slate-400" />
                <select value={filter} onChange={(e) => setFilter(e.target.value)}
                  className="bg-transparent py-2.5 text-sm outline-none">
                  <option>All</option>
                  <option>Stable</option>
                  <option>Under Review</option>
                  <option>Attention</option>
                </select>
              </div>
              <button onClick={loadPatients} disabled={loading}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left">
              <thead>
                <tr className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-4">Patient</th>
                  <th className="px-5 py-4">Contact</th>
                  <th className="px-5 py-4">Condition</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Registered</th>
                  <th className="px-5 py-4">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredPatients.map((patient) => (
                  <tr key={patient.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700">
                          {patient.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                        </div>
                        <div>
                          <p className="text-sm font-semibold">{patient.name}</p>
                          <p className="text-xs text-slate-400">{patient.id} · {patient.age} years · {patient.gender}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <p className="flex items-center gap-2 text-xs text-slate-600"><Phone size={13}/>{patient.phone}</p>
                      <p className="mt-1 flex items-center gap-2 text-xs text-slate-400"><Mail size={13}/>{patient.email}</p>
                    </td>

                    <td className="px-5 py-4 text-sm text-slate-600">{patient.condition}</td>

                    <td className="px-5 py-4">
                      <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                        patient.status === "Stable" ? "bg-emerald-50 text-emerald-700" :
                        patient.status === "Attention" ? "bg-rose-50 text-rose-700" :
                        "bg-amber-50 text-amber-700"
                      }`}>{patient.status}</span>
                    </td>

                    <td className="px-5 py-4 text-xs text-slate-500">{patient.joined}</td>

                    <td className="relative px-5 py-4">
                      <div className="flex items-center gap-1">
                        <button title="View patient" onClick={() => openPatientProfile(patient)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600">
                          <Eye size={17}/>
                        </button>
                        <button title="Edit patient" onClick={() => openEdit(patient)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                          <Pencil size={16}/>
                        </button>
                        <button title="More actions" onClick={() => setMenuId(menuId === patient.id ? null : patient.id)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-slate-100">
                          <MoreHorizontal size={18}/>
                        </button>
                        {menuId === patient.id && (
                          <div className="absolute right-8 top-12 z-20 w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                            <button onClick={() => deletePatient(patient.id)}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-rose-600 hover:bg-rose-50">
                              <Trash2 size={14}/> Delete record
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {loading && (
              <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-400">
                <Loader2 size={18} className="animate-spin" /> Loading patients...
              </div>
            )}
            {!loading && filteredPatients.length === 0 && (
              <div className="p-12 text-center text-sm text-slate-400">
                No patients found. Add a patient or try another search.
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 p-4">
            <p className="text-xs text-slate-400">Showing {filteredPatients.length} records</p>
            <div className="flex gap-2">
              <button disabled className="rounded-lg border border-slate-200 p-2 text-slate-300"><ChevronLeft size={16}/></button>
              <button className="rounded-lg border border-blue-600 bg-blue-600 px-3 text-xs font-semibold text-white">1</button>
              <button disabled className="rounded-lg border border-slate-200 p-2 text-slate-300"><ChevronRight size={16}/></button>
            </div>
          </div>
        </section>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
          <div className="my-auto w-full max-w-xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h2 className="text-lg font-bold">{editing ? "Edit Patient" : "Register New Patient"}</h2>
                <p className="mt-1 text-xs text-slate-400">Enter the patient's basic information.</p>
              </div>
              <button onClick={() => setShowForm(false)} className="rounded-lg p-2 hover:bg-slate-100"><X size={19}/></button>
            </div>

            <form onSubmit={savePatient} className="space-y-4 p-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Full Name *</label>
                <input required value={form.name} onChange={e => setForm({...form, name:e.target.value})}
                  placeholder="Enter patient name" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"/>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">Age *</label>
                  <input required type="number" min="0" max="120" value={form.age}
                    onChange={e => setForm({...form, age:e.target.value})}
                    placeholder="Age" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"/>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">Gender</label>
                  <select value={form.gender} onChange={e => setForm({...form, gender:e.target.value})}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none">
                    <option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Phone *</label>
                <input required value={form.phone} onChange={e => setForm({...form, phone:e.target.value})}
                  placeholder="Phone number" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"/>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Email</label>
                <input type="email" value={form.email} onChange={e => setForm({...form, email:e.target.value})}
                  placeholder="patient@example.com" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"/>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">Medical Condition / Reason for Visit *</label>
                <input required value={form.condition} onChange={e => setForm({...form, condition:e.target.value})}
                  placeholder="Enter condition or reason" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500"/>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button type="button" onClick={() => setShowForm(false)}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={saving}
                  className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                  {saving ? "Saving..." : editing ? "Save Changes" : "Register Patient"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Patient Profile</h2>
              <button onClick={() => setSelected(null)} className="rounded-lg p-2 hover:bg-slate-100"><X size={19}/></button>
            </div>
            <div className="mt-5 flex items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-lg font-bold text-blue-700">
                {selected.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
              </div>
              <div>
                <h3 className="font-bold">{selected.name}</h3>
                <p className="text-xs text-slate-400">{selected.id}</p>
              </div>
            </div>
            <div className="mt-6 space-y-4">
              {[
                ["Age", `${selected.age} years`],
                ["Gender", selected.gender],
                ["Phone", selected.phone],
                ["Email", selected.email || "Not provided"],
                ["Condition", selected.condition],
                ["Status", selected.status],
                ["Registered", selected.joined],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b border-slate-100 pb-3 text-sm">
                  <span className="text-slate-400">{label}</span>
                  <span className="text-right font-medium text-slate-700">{value}</span>
                </div>
              ))}
            </div>
            <button
              onClick={() => { window.location.href = `/ai?tab=risk&patient=${encodeURIComponent(selected.id)}`; }}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              <HeartPulse size={17} /> New Risk Assessment
            </button>
            <p className="mt-2 text-center text-[11px] leading-5 text-slate-400">
              Opens the experimental diabetes model with this patient selected. Clinical measurements must be entered and verified before running it.
            </p>
            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">Medical Reports</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {patientReports.length} linked report{patientReports.length === 1 ? "" : "s"}
                  </p>
                </div>
                <button onClick={() => openPatientProfile(selected)} disabled={reportsLoading}
                  title="Refresh patient reports"
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-50">
                  <RefreshCw size={15} className={reportsLoading ? "animate-spin" : ""} />
                </button>
              </div>
              {reportsLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
                  <Loader2 size={18} className="animate-spin" /> Loading reports...
                </div>
              ) : reportsError ? (
                <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{reportsError}</p>
              ) : patientReports.length === 0 ? (
                <div className="mt-3 rounded-xl bg-slate-50 p-5 text-center">
                  <FileText size={24} className="mx-auto text-slate-300" />
                  <p className="mt-2 text-sm font-medium text-slate-600">No medical reports yet</p>
                  <p className="mt-1 text-xs text-slate-400">Reports uploaded for this patient will appear here.</p>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {patientReports.map((report) => (
                    <div key={report.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                          <FileText size={17} />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">{report.filename}</p>
                          <p className="mt-1 text-xs text-slate-400">
                            {report.category || "Medical Report"} · {report.pages_processed || 0} pages
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs text-slate-500">
                        {report.created_at ? new Date(report.created_at).toLocaleDateString("en-IN") : "—"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">Appointments</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {patientAppointments.length} appointment{patientAppointments.length === 1 ? "" : "s"} linked
                  </p>
                </div>
                <CalendarDays size={18} className="text-blue-600" />
              </div>
              {appointmentsLoading ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-400">
                  <Loader2 size={17} className="animate-spin" /> Loading appointments...
                </div>
              ) : appointmentsError ? (
                <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{appointmentsError}</p>
              ) : patientAppointments.length === 0 ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">No appointments scheduled for this patient.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {patientAppointments.map((appointment) => (
                    <div key={appointment.id} className="rounded-xl border border-slate-200 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-800">{appointment.appointment_type}</p>
                          <p className="mt-1 text-xs text-slate-500">{appointment.doctor}</p>
                          <p className="mt-1 text-xs text-slate-400">
                            {appointment.appointment_date} · {appointment.appointment_time.slice(0, 5)}
                          </p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                          appointment.status === "Completed" ? "bg-emerald-50 text-emerald-700" :
                          appointment.status === "Cancelled" ? "bg-red-50 text-red-700" :
                          "bg-blue-50 text-blue-700"
                        }`}>{appointment.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">Chest X-ray CNN Analysis</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {chestXrayAssessments.length} saved X-ray assessment{chestXrayAssessments.length === 1 ? "" : "s"}
                  </p>
                </div>
                <Activity size={18} className="text-blue-600" />
              </div>

              <div className="mt-3 rounded-xl border border-dashed border-blue-200 bg-blue-50/50 p-4">
                <label className="block text-sm font-semibold text-slate-700">Upload chest X-ray</label>
                <p className="mt-1 text-xs text-slate-500">JPEG, PNG, BMP or WEBP · Maximum 10 MB</p>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/bmp,image/webp"
                  disabled={chestXrayUploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setSelectedChestXrayFile(file);
                    setChestXrayError("");
                  }}
                  className="mt-3 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-blue-700 disabled:opacity-50"
                />
                {selectedChestXrayFile && (
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="min-w-0 truncate text-xs text-slate-600">
                      Selected: <span className="font-semibold">{selectedChestXrayFile.name}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => void uploadChestXray()}
                      disabled={chestXrayUploading}
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {chestXrayUploading ? (
                        <><Loader2 size={15} className="animate-spin" /> Analyzing...</>
                      ) : "Analyze X-ray"}
                    </button>
                  </div>
                )}
                {chestXrayUploading && (
                  <p className="mt-3 flex items-center gap-2 text-xs text-blue-700">
                    <Loader2 size={15} className="animate-spin" /> Running CNN prediction and saving assessment...
                  </p>
                )}
              </div>

              {chestXrayError && (
                <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{chestXrayError}</p>
              )}
              {chestXrayLoading ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-400">
                  <Loader2 size={17} className="animate-spin" /> Loading X-ray history...
                </div>
              ) : chestXrayAssessments.length === 0 ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">
                  No chest X-ray assessments saved for this patient.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {chestXrayAssessments.map((assessment) => (
                    <div key={assessment.id} className="rounded-xl border border-slate-200 p-3">
                      <div className="flex flex-col gap-3 sm:flex-row">
                        {assessment.image_url ? (
                          <a href={assessment.image_url} target="_blank" rel="noreferrer" className="block h-28 w-full shrink-0 overflow-hidden rounded-lg bg-slate-100 sm:w-36">
                            <img src={assessment.image_url} alt="Stored chest X-ray" className="h-full w-full object-cover" />
                          </a>
                        ) : (
                          <div className="flex h-28 w-full shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400 sm:w-36">Image unavailable</div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                              assessment.prediction === "PNEUMONIA" ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"
                            }`}>{assessment.prediction}</span>
                            <span className="text-lg font-bold text-slate-900">{Number(assessment.confidence).toFixed(2)}%</span>
                          </div>
                          <p className="mt-2 truncate text-xs font-medium text-slate-700">{assessment.filename}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            NORMAL {Number(assessment.normal_probability).toFixed(2)}% · PNEUMONIA {Number(assessment.pneumonia_probability).toFixed(2)}%
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            {assessment.model} · {assessment.created_at ? new Date(assessment.created_at).toLocaleString("en-IN") : "—"}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 text-[11px] leading-5 text-amber-700">
                Experimental image-classification output only. Model confidence is not the probability that a patient has pneumonia. Not for diagnosis, screening, or treatment decisions; images require review by a qualified radiologist.
              </p>
            </div>

            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">Diabetes Assessment History</h3>
                  <p className="mt-1 text-xs text-slate-400">{diabetesAssessments.length} saved assessment{diabetesAssessments.length === 1 ? "" : "s"}</p>
                </div>
                <HeartPulse size={18} className="text-blue-600" />
              </div>
              {assessmentsLoading ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-400"><Loader2 size={17} className="animate-spin" /> Loading assessment history...</div>
              ) : assessmentsError ? (
                <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{assessmentsError}</p>
              ) : diabetesAssessments.length === 0 ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">No saved diabetes assessments yet.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {diabetesAssessments.map((assessment) => (
                    <div key={assessment.id} className="rounded-xl border border-slate-200 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-800">{assessment.prediction === 1 ? "Positive class predicted" : "Negative class predicted"}</p>
                          <p className="mt-1 text-xs text-slate-400">{assessment.model} · Threshold {(Number(assessment.threshold) * 100).toFixed(0)}%</p>
                        </div>
                        <p className="text-lg font-bold text-slate-900">{Number(assessment.risk_probability).toFixed(2)}%</p>
                      </div>
                      <p className="mt-2 text-xs text-slate-400">{assessment.created_at ? new Date(assessment.created_at).toLocaleString("en-IN") : "—"}</p>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 text-[11px] leading-5 text-amber-700">Experimental model estimates only; not a diagnosis or clinical risk assessment.</p>
            </div>

            <button onClick={() => { setSelected(null); openEdit(selected); }}
              className="mt-6 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700">
              Edit Patient
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
