"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays, Clock, CheckCircle2, XCircle, Search, Plus,
  Trash2, Pencil, CalendarCheck, Stethoscope, X, RefreshCw, Loader2
} from "lucide-react";

const API_URL = "http://127.0.0.1:8000";

type Patient = { id: string; name: string };
type Status = "Scheduled" | "Completed" | "Cancelled";
type Appointment = {
  id: string;
  patient_id: string;
  doctor: string;
  appointment_type: string;
  appointment_date: string;
  appointment_time: string;
  status: Status;
  created_at?: string;
  patient_name?: string;
};

const emptyForm = {
  patient_id: "",
  doctor: "Dr. Michael Reed",
  appointment_type: "General Consultation",
  appointment_date: new Date().toISOString().slice(0, 10),
  appointment_time: "09:00",
  status: "Scheduled" as Status,
};

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [modal, setModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [patientResponse, appointmentResponse] = await Promise.all([
        fetch(`${API_URL}/api/patients`),
        fetch(`${API_URL}/api/appointments`),
      ]);
      const patientData = await patientResponse.json();
      const appointmentData = await appointmentResponse.json();
      if (!patientResponse.ok) throw new Error(patientData.detail || "Could not load patients.");
      if (!appointmentResponse.ok) throw new Error(appointmentData.detail || "Could not load appointments.");
      const patientList: Patient[] = (patientData.patients || []).map((p: any) => ({ id: p.id, name: p.name }));
      setPatients(patientList);
      const names = new Map(patientList.map((p) => [p.id, p.name]));
      setAppointments((appointmentData.appointments || []).map((a: Appointment) => ({
        ...a, patient_name: names.get(a.patient_id) || "Unknown patient",
      })));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load appointments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const filtered = useMemo(() => appointments.filter((a) => {
    const q = search.toLowerCase();
    const matchesSearch = `${a.patient_name || ""} ${a.doctor} ${a.appointment_type}`.toLowerCase().includes(q);
    return matchesSearch && (filter === "All" || a.status === filter);
  }), [appointments, search, filter]);

  const stats = [
    { label: "Total Appointments", value: appointments.length, icon: CalendarDays, color: "blue" },
    { label: "Scheduled", value: appointments.filter(a => a.status === "Scheduled").length, icon: Clock, color: "amber" },
    { label: "Completed", value: appointments.filter(a => a.status === "Completed").length, icon: CheckCircle2, color: "green" },
    { label: "Cancelled", value: appointments.filter(a => a.status === "Cancelled").length, icon: XCircle, color: "red" },
  ];

  const openAdd = () => {
    setEditingId(null);
    setForm({ ...emptyForm, patient_id: patients[0]?.id || "" });
    setError("");
    setNotice("");
    setModal(true);
  };

  const openEdit = (a: Appointment) => {
    setEditingId(a.id);
    setForm({
      patient_id: a.patient_id,
      doctor: a.doctor,
      appointment_type: a.appointment_type,
      appointment_date: a.appointment_date,
      appointment_time: a.appointment_time.slice(0, 5),
      status: a.status,
    });
    setError("");
    setModal(true);
  };

  const saveAppointment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch(
        editingId ? `${API_URL}/api/appointments/${editingId}` : `${API_URL}/api/appointments`,
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not save appointment.");
      setModal(false);
      setNotice(editingId ? "Appointment updated successfully." : "Appointment created successfully.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save appointment.");
    } finally {
      setSaving(false);
    }
  };

  const deleteAppointment = async (id: string) => {
    if (!window.confirm("Delete this appointment?")) return;
    setError("");
    try {
      const response = await fetch(`${API_URL}/api/appointments/${id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Could not delete appointment.");
      setNotice("Appointment deleted.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete appointment.");
    }
  };

  const statusStyle = (status: Status) => {
    if (status === "Completed") return "bg-emerald-50 text-emerald-700";
    if (status === "Cancelled") return "bg-red-50 text-red-700";
    return "bg-blue-50 text-blue-700";
  };

  return (
    <div className="min-h-screen bg-[#f7f9fc] p-5 text-slate-800 md:p-8">
      <div className="mx-auto max-w-[1500px] space-y-7">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-blue-600">Healthcare / Workspace</p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">Appointments</h1>
            <p className="mt-2 text-sm text-slate-500">Manage patient visits, schedules and consultations.</p>
          </div>
          <button onClick={openAdd} disabled={!patients.length}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
            <Plus size={18} /> New Appointment
          </button>
        </div>

        {error && !modal && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}
        {!patients.length && !loading && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Register a patient first before creating an appointment.</div>}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => {
            const Icon = stat.icon;
            const colors: Record<string, string> = {
              blue: "text-blue-600", amber: "text-amber-600",
              green: "text-emerald-600", red: "text-red-600",
            };
            return <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-50"><Icon size={21} className={colors[stat.color]} /></div>
              <p className="mt-5 text-sm text-slate-500">{stat.label}</p>
              <h2 className="mt-1 text-3xl font-bold text-slate-900">{stat.value}</h2>
            </div>;
          })}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 p-5 md:flex-row md:items-center">
            <div><h2 className="font-bold text-slate-900">Appointment Schedule</h2><p className="mt-1 text-xs text-slate-400">View and manage all appointments</p></div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                <Search size={17} className="text-slate-400" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search appointments..." className="w-full text-sm outline-none sm:w-52" />
              </div>
              <select value={filter} onChange={e => setFilter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none">
                <option>All</option><option>Scheduled</option><option>Completed</option><option>Cancelled</option>
              </select>
              <button onClick={loadData} className="flex items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-slate-500 hover:bg-slate-50" title="Refresh"><RefreshCw size={16} /></button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left">
              <thead><tr className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-4">Patient</th><th className="px-5 py-4">Doctor</th><th className="px-5 py-4">Appointment Type</th><th className="px-5 py-4">Date &amp; Time</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Actions</th>
              </tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={6} className="px-5 py-12 text-center text-sm text-slate-400"><Loader2 className="mr-2 inline animate-spin" size={17} />Loading appointments...</td></tr> :
                  filtered.map(a => <tr key={a.id} className="border-t border-slate-100 hover:bg-slate-50/70">
                    <td className="px-5 py-4"><div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-blue-700">{(a.patient_name || "?").split(" ").map(n => n[0]).join("").slice(0, 2)}</div>
                      <span className="text-sm font-semibold">{a.patient_name}</span>
                    </div></td>
                    <td className="px-5 py-4 text-sm text-slate-600">{a.doctor}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">{a.appointment_type}</td>
                    <td className="px-5 py-4"><p className="text-sm font-medium">{a.appointment_date}</p><p className="mt-1 flex items-center gap-1 text-xs text-slate-400"><Clock size={12} /> {a.appointment_time.slice(0, 5)}</p></td>
                    <td className="px-5 py-4"><span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(a.status)}`}>{a.status}</span></td>
                    <td className="px-5 py-4"><div className="flex items-center gap-1">
                      <button onClick={() => openEdit(a)} title="Edit" className="rounded-lg p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-600"><Pencil size={16} /></button>
                      <button onClick={() => deleteAppointment(a.id)} title="Delete" className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>
                    </div></td>
                  </tr>)}
                {!loading && filtered.length === 0 && <tr><td colSpan={6} className="px-5 py-12 text-center text-sm text-slate-400">No appointments found.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><CalendarCheck size={21} /></div><div><h3 className="font-bold">Appointment Management</h3><p className="text-xs text-slate-400">Connected to Supabase</p></div></div>
            <p className="mt-4 text-sm leading-6 text-slate-500">Create, update and manage patient consultations. Appointment records are saved in the database and remain available after refreshing the page.</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><Stethoscope size={21} /></div><div><h3 className="font-bold">Clinical Scheduling</h3><p className="text-xs text-slate-400">Doctor and consultation overview</p></div></div>
            <p className="mt-4 text-sm leading-6 text-slate-500">Track consultation types, assigned doctors, dates and appointment status from one workspace.</p>
          </div>
        </section>
      </div>

      {modal && <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
        <div className="my-8 w-full max-w-xl rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-100 p-5">
            <div><h2 className="text-lg font-bold">{editingId ? "Edit Appointment" : "New Appointment"}</h2><p className="mt-1 text-xs text-slate-400">Select a registered patient and enter appointment details.</p></div>
            <button onClick={() => setModal(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={20} /></button>
          </div>
          <form onSubmit={saveAppointment} className="space-y-4 p-5">
            {error && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}
            <div><label className="mb-2 block text-sm font-medium">Patient</label>
              <select required value={form.patient_id} onChange={e => setForm({ ...form, patient_id: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-500">
                <option value="">Select patient</option>{patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div><label className="mb-2 block text-sm font-medium">Assigned Doctor</label>
              <select value={form.doctor} onChange={e => setForm({ ...form, doctor: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none">
                <option>Dr. Michael Reed</option><option>Dr. Sarah Wilson</option><option>Dr. James Carter</option>
              </select>
            </div>
            <div><label className="mb-2 block text-sm font-medium">Appointment Type</label>
              <select value={form.appointment_type} onChange={e => setForm({ ...form, appointment_type: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none">
                <option>General Consultation</option><option>Cardiology Review</option><option>Diabetes Review</option><option>Respiratory Review</option><option>Follow-up Visit</option><option>Other</option>
              </select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="mb-2 block text-sm font-medium">Date</label><input required type="date" min={new Date().toISOString().slice(0, 10)} value={form.appointment_date} onChange={e => setForm({ ...form, appointment_date: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none" /></div>
              <div><label className="mb-2 block text-sm font-medium">Time</label><input required type="time" value={form.appointment_time} onChange={e => setForm({ ...form, appointment_time: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none" /></div>
            </div>
            <div><label className="mb-2 block text-sm font-medium">Status</label><select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as Status })} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none"><option>Scheduled</option><option>Completed</option><option>Cancelled</option></select></div>
            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button type="button" onClick={() => setModal(false)} className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={saving} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{saving ? "Saving..." : editingId ? "Save Changes" : "Create Appointment"}</button>
            </div>
          </form>
        </div>
      </div>}
    </div>
  );
}
