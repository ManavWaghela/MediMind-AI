
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import {
  LayoutDashboard,
  Users,
  CalendarDays,
  FileText,
  BrainCircuit,
  Activity,
  Settings,
  Bell,
  Search,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  HeartPulse,
  Clock,
  MoreHorizontal,
  Menu,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from "recharts";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Patients", icon: Users },
  { label: "Appointments", icon: CalendarDays },
  { label: "Medical Reports", icon: FileText },
  { label: "AI Intelligence", icon: BrainCircuit },
  { label: "Risk Analytics", icon: Activity },
];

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

type Appointment = {
  id: string;
  patient_id: string;
  doctor: string;
  appointment_type: string;
  appointment_date: string;
  appointment_time: string;
  status: "Scheduled" | "Completed" | "Cancelled";
};

const API_BASE = "http://127.0.0.1:8000";

const riskData = [
  { name: "Low", value: 64 },
  { name: "Moderate", value: 25 },
  { name: "High", value: 11 },
];

export default function Home() {
  const router = useRouter();

  const [active, setActive] = useState("Overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [reportCount, setReportCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      setLoading(true);
      setDashboardError("");
      try {
        const [patientsResponse, appointmentsResponse, reportsResponse] = await Promise.all([
          fetch(`${API_BASE}/api/patients`),
          fetch(`${API_BASE}/api/appointments`),
          fetch(`${API_BASE}/api/medical-reports`),
        ]);

        if (!patientsResponse.ok || !appointmentsResponse.ok || !reportsResponse.ok) {
          throw new Error("One or more dashboard APIs returned an error.");
        }

        const [patientsData, appointmentsData, reportsData] = await Promise.all([
          patientsResponse.json(),
          appointmentsResponse.json(),
          reportsResponse.json(),
        ]);

        if (cancelled) return;
        setPatients(patientsData.patients || []);
        setAppointments(appointmentsData.appointments || []);
        setReportCount(reportsData.total_reports ?? (reportsData.reports || []).length);
      } catch (error) {
        if (!cancelled) {
          setDashboardError(
            error instanceof Error ? error.message : "Could not load dashboard data."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, []);

  const patientNames = useMemo(
    () => new Map(patients.map((patient) => [patient.id, patient.name])),
    [patients]
  );

  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const upcomingAppointments = useMemo(
    () =>
      appointments
        .filter(
          (appointment) =>
            appointment.status === "Scheduled" &&
            appointment.appointment_date >= todayKey
        )
        .sort((a, b) =>
          `${a.appointment_date} ${a.appointment_time}`.localeCompare(
            `${b.appointment_date} ${b.appointment_time}`
          )
        ),
    [appointments, todayKey]
  );

  const activityData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      return {
        day: date.toLocaleDateString("en-US", { weekday: "short" }),
        key,
        patients: patients.filter((patient) => patient.created_at?.slice(0, 10) === key).length,
      };
    });
    return days;
  }, [patients]);

  const recentPatients = useMemo(() => patients.slice(0, 4), [patients]);

  const formatAppointmentDate = (date: string) =>
    new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
    });

  const formatAppointmentTime = (time: string) => {
    const [hours, minutes] = time.split(":");
    const date = new Date();
    date.setHours(Number(hours), Number(minutes || 0), 0, 0);
    return date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  };

  const routes: Record<string, string> = {
    Overview: "/",
    Patients: "/patients",
    Appointments: "/appointments",
    "Medical Reports": "/reports",
    "AI Intelligence": "/ai",
    "Risk Analytics": "/analytics",
    "Document Library": "/documents",
  };

  const handleNavigation = (label: string) => {
    setActive(label);
    setMobileMenu(false);

    const path = routes[label];

    if (path) {
      router.push(path);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f9fc] text-slate-800">

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:translate-x-0 ${
          mobileMenu ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-20 items-center gap-3 border-b border-slate-100 px-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <HeartPulse size={23} />
          </div>

          <div>
            <h1 className="text-lg font-bold tracking-tight">
              MediMind <span className="text-blue-600">AI</span>
            </h1>
            <p className="text-[10px] font-medium uppercase tracking-widest text-slate-400">
              Healthcare Intelligence
            </p>
          </div>
        </div>

        <div className="px-4 py-7">
          <p className="mb-4 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Workspace
          </p>

          <nav className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon;
              const selected = active === item.label;

              return (
                <button
                  key={item.label}
                  onClick={() => handleNavigation(item.label)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
                    selected
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <Icon size={19} />
                  {item.label}

                  {item.label === "AI Intelligence" && (
                    <span className="ml-auto rounded-md bg-blue-100 px-2 py-0.5 text-[9px] font-bold text-blue-700">
                      AI
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto border-t border-slate-100 p-4">
          <button
            onClick={() => setActive("Settings")}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-slate-500 hover:bg-slate-50"
          >
            <Settings size={19} /> Settings
          </button>

          <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
              DR
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                Dr. Michael Reed
              </p>
              <p className="text-xs text-slate-400">Administrator</p>
            </div>

            <MoreHorizontal size={18} className="text-slate-400" />
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileMenu && (
        <button
          aria-label="Close navigation"
          onClick={() => setMobileMenu(false)}
          className="fixed inset-0 z-40 bg-slate-950/30 lg:hidden"
        />
      )}

      {/* Main */}
      <main className="min-h-screen lg:ml-64">

        {/* Header */}
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur-xl md:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenu(!mobileMenu)}
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
            >
              <Menu size={21} />
            </button>

            <div>
              <p className="text-xs text-slate-400">
                Healthcare / {active}
              </p>
              <h2 className="text-lg font-bold">{active}</h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 md:flex">
              <Search size={17} className="text-slate-400" />
              <input
                placeholder="Search anything..."
                className="w-36 bg-transparent text-sm outline-none"
              />
              <span className="text-xs text-slate-400">⌘ K</span>
            </div>

            <button className="relative rounded-xl border border-slate-200 p-2.5 hover:bg-slate-50">
              <Bell size={18} />
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500" />
            </button>

            <div className="hidden h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 sm:flex">
              DR
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1600px] space-y-7 p-5 md:p-8">
          {dashboardError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Could not load live dashboard data. Check that the backend is running at {API_BASE}. {dashboardError}
            </div>
          )}

          {/* Welcome */}
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-medium text-blue-600">
                {today.toLocaleDateString("en-IN", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
              </p>

              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
                Good morning, Dr. Reed 👋
              </h1>

              <p className="mt-2 text-sm text-slate-500">
                Here is what's happening across your healthcare workspace.
              </p>
            </div>

            <button
              onClick={() => router.push("/patients")}
              className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700"
            >
              <Plus size={18} /> Add New Patient
            </button>
          </section>

          {/* Stats */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { title: "Total Patients", value: loading ? "…" : String(patients.length), change: "Live data", icon: Users, color: "blue", trend: "up" },
              { title: "Upcoming Appointments", value: loading ? "…" : String(upcomingAppointments.length), change: "Scheduled", icon: CalendarDays, color: "violet", trend: "up" },
              { title: "Reports Analyzed", value: loading ? "…" : String(reportCount), change: "Total reports", icon: FileText, color: "cyan", trend: "up" },
              { title: "Risk Alerts", value: "—", change: "Not connected", icon: ShieldCheck, color: "rose", trend: "down" },
            ].map((stat) => {
              const Icon = stat.icon;

              const colorClasses: Record<string, string> = {
                blue: "bg-blue-50 text-blue-600",
                violet: "bg-violet-50 text-violet-600",
                cyan: "bg-cyan-50 text-cyan-600",
                rose: "bg-rose-50 text-rose-600",
              };

              return (
                <div
                  key={stat.title}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${colorClasses[stat.color]}`}>
                      <Icon size={21} />
                    </div>

                    <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      {stat.trend === "up" ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}
                      {stat.change}
                    </span>
                  </div>

                  <p className="mt-5 text-sm text-slate-500">{stat.title}</p>
                  <h3 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">{stat.value}</h3>
                </div>
              );
            })}
          </section>

          {/* Charts */}
          <section className="grid gap-5 xl:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">Patient Activity</h3>
                  <p className="mt-1 text-xs text-slate-400">New patient registrations over the last 7 days</p>
                </div>

                <select className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none">
                  <option>This Week</option>
                  <option>This Month</option>
                </select>
              </div>

              <div className="mt-6 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={activityData}>
                    <defs>
                      <linearGradient id="patientGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2563eb" stopOpacity={0.2} />
                        <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                      </linearGradient>
                    </defs>

                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                    <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#94a3b8" }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#94a3b8" }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="patients" stroke="#2563eb" strokeWidth={2.5} fill="url(#patientGradient)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="font-bold text-slate-900">Patient Risk Distribution</h3>
              <p className="mt-1 text-xs text-slate-400">Illustrative sample distribution — not live patient risk data</p>

              <div className="mt-6 h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={riskData} layout="vertical">
                    <XAxis type="number" hide domain={[0, 100]} />
                    <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} width={75} tick={{ fontSize: 12, fill: "#64748b" }} />
                    <Tooltip />
                    <Bar dataKey="value" fill="#2563eb" radius={[0, 6, 6, 0]} barSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-4">
                {riskData.map((risk, i) => (
                  <div key={risk.name} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-slate-500">
                      <span className={`h-2.5 w-2.5 rounded-full ${i === 0 ? "bg-emerald-500" : i === 1 ? "bg-amber-500" : "bg-red-500"}`} />
                      {risk.name}
                    </span>
                    <span className="font-semibold">{risk.value}%</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* AI Insight */}
          <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-blue-700 to-indigo-700 p-6 text-white shadow-lg shadow-blue-900/10 md:p-7">
            <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
              <div className="max-w-xl">
                <div className="flex items-center gap-2 text-blue-100">
                  <BrainCircuit size={20} />
                  <span className="text-xs font-bold uppercase tracking-widest">MediMind AI Intelligence</span>
                </div>

                <h3 className="mt-3 text-xl font-bold md:text-2xl">
                  Your healthcare intelligence center
                </h3>

                <p className="mt-2 text-sm leading-6 text-blue-100">
                  Analyze medical documents, generate clinical summaries,
                  explore patient information and review experimental risk assessments in one place.
                </p>

                <button
                  onClick={() => handleNavigation("AI Intelligence")}
                  className="mt-5 flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-blue-700 transition hover:bg-blue-50"
                >
                  Explore AI Intelligence <ChevronRight size={17} />
                </button>
              </div>

              <div className="flex h-28 w-28 shrink-0 items-center justify-center self-center rounded-full border border-white/20 bg-white/10 md:h-36 md:w-36">
                <BrainCircuit size={65} strokeWidth={1.2} className="text-blue-100" />
              </div>
            </div>
          </section>

          {/* Recent Patients */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
              <div>
                <h3 className="font-bold text-slate-900">Recent Patients</h3>
                <p className="mt-1 text-xs text-slate-400">Latest patient records in your workspace</p>
              </div>

              <button
                onClick={() => router.push("/patients")}
                className="text-sm font-semibold text-blue-600 hover:text-blue-700"
              >
                View all patients →
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-left">
                <thead>
                  <tr className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="px-5 py-4">Patient</th>
                    <th className="px-5 py-4">Condition</th>
                    <th className="px-5 py-4">Added</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {recentPatients.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-500">
                        {loading ? "Loading patients..." : "No patient records found."}
                      </td>
                    </tr>
                  ) : recentPatients.map((patient) => (
                    <tr key={patient.id} className="border-t border-slate-100 transition hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700">
                            {patient.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{patient.name}</p>
                            <p className="text-xs text-slate-400">{patient.id.slice(0, 8).toUpperCase()}</p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4 text-sm text-slate-500">{patient.condition || "Not specified"}</td>
                      <td className="px-5 py-4 text-xs text-slate-500">{patient.created_at ? new Date(patient.created_at).toLocaleDateString("en-IN") : "—"}</td>

                      <td className="px-5 py-4">
                        <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                          (patient.status || "Stable").toLowerCase() === "stable"
                            ? "bg-emerald-50 text-emerald-700"
                            : (patient.status || "").toLowerCase().includes("attention")
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-700"
                        }`}>
                          {patient.status}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <button className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                          <MoreHorizontal size={18} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Appointments and System Status */}
          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Upcoming Appointments</h3>
                <CalendarDays size={19} className="text-blue-600" />
              </div>

              {upcomingAppointments.length === 0 ? (
                <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                  {loading ? "Loading appointments..." : "No upcoming scheduled appointments."}
                </p>
              ) : (
                upcomingAppointments.slice(0, 3).map((appointment) => {
                  const patientName = patientNames.get(appointment.patient_id) || "Patient";
                  return (
                    <div key={appointment.id} className="mt-5 flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-50 text-xs font-bold text-violet-700">
                        {patientName.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{patientName}</p>
                        <p className="text-xs text-slate-400">{appointment.appointment_type} · {formatAppointmentDate(appointment.appointment_date)}</p>
                      </div>

                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-500">
                        <Clock size={13} /> {formatAppointmentTime(appointment.appointment_time)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">System Status</h3>
                <Activity size={19} className="text-emerald-600" />
              </div>

              <p className="mt-2 text-xs text-slate-400">
                Core patient, appointment and report data is loaded from your backend. AI modules may still be under development.
              </p>

              {[
                "Frontend application",
                "Patient management interface",
                "Analytics dashboard",
                "AI services",
              ].map((service, i) => (
                <div key={service} className="mt-4 flex items-center justify-between">
                  <span className="text-sm text-slate-600">{service}</span>
                  <span className={`rounded-full px-3 py-1 text-[10px] font-bold ${
                    i < 3 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                  }`}>
                    {i < 3 ? "UI READY" : "PENDING"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <footer className="pb-4 pt-2 text-center text-xs text-slate-400">
            © 2026 MediMind AI. Healthcare Intelligence Platform.
          </footer>
        </div>
      </main>
    </div>
  );
}
