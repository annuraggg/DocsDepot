import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Archive,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Check,
  Database,
  Download,
  FileCheck2,
  FileText,
  KeyRound,
  LayoutTemplate,
  Link2,
  Lock,
  LogOut,
  Menu,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  Webhook,
  X,
} from "lucide-react";
import Cookies from "js-cookie";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import createAxiosClient from "./config/axios";
import "./enterprise.css";

type ApiResponse<T> = {
  success: boolean;
  message: string;
  data: T;
};

type User = {
  _id: string;
  fname: string;
  lname: string;
  mid: string;
  role: "A" | "F" | "S";
  social?: { email?: string };
  permissions?: string[];
  createdAt?: string;
};

type Certificate = {
  _id: string;
  name: string;
  issuingOrganization: string;
  lifecycleState?: LifecycleState;
  status: "approved" | "pending" | "rejected";
  verificationCode?: string;
  uploadType: "url" | "print" | "file";
  createdAt?: string;
  updatedAt?: string;
  issuedAt?: string;
  verifiedAt?: string;
  user?: User;
};

type LifecycleState =
  | "draft"
  | "review"
  | "approval"
  | "issued"
  | "verified"
  | "revoked"
  | "archived";

type Organization = {
  _id: string;
  name: string;
  legalName?: string;
  slug: string;
  domain?: string;
  type: string;
  status: "active" | "trial" | "suspended" | "archived";
  billing?: { plan?: string; seatLimit?: number; certificateLimit?: number };
  settings?: {
    publicVerification?: boolean;
    requireQrVerification?: boolean;
    retentionYears?: number;
  };
  updatedAt?: string;
};

type Template = {
  _id: string;
  name: string;
  category: string;
  status: "draft" | "active" | "archived";
  description?: string;
  design?: { accentColor?: string; layout?: string };
  updatedAt?: string;
};

type StoredObject = {
  _id: string;
  key: string;
  purpose: string;
  ownerType: string;
  originalName: string;
  contentType: string;
  size: number;
  status: string;
  createdAt?: string;
};

type AuditEvent = {
  _id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actor?: User;
  createdAt?: string;
};

type ApiKey = {
  _id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  status: "active" | "revoked";
  createdAt?: string;
};

type WebhookEndpoint = {
  _id: string;
  name: string;
  url: string;
  events: string[];
  status: "active" | "paused" | "failed";
  failureCount?: number;
};

type ReportSubscription = {
  _id: string;
  name: string;
  reportType: string;
  cadence: string;
  format: string;
  status: "active" | "paused";
  recipients: string[];
};

type SecuritySettings = {
  mfaRequired: boolean;
  passwordRotationDays: number;
  sessionTimeoutMinutes: number;
  ipAllowlist: string[];
  auditRetentionDays: number;
  publicVerificationEnabled: boolean;
  webhookSigningRequired: boolean;
};

type Overview = {
  summary: {
    organizations: number;
    users: number;
    certificates: number;
    pendingReviews: number;
    issuedCertificates: number;
    verificationRate: number;
    revocationRate: number;
    storageBytes: number;
    templates: number;
    activeApiKeys: number;
    activeWebhooks: number;
  };
  lifecycleCounts: Record<LifecycleState, number>;
  monthly: { month: string; issued: number; submitted: number; verified: number }[];
  userCounts: { admins: number; operators: number; recipients: number };
  organizations: Organization[];
  templates: Template[];
  certificates: Certificate[];
  users: User[];
  storage: {
    objects: StoredObject[];
    totalBytes: number;
    byPurpose: { purpose: string; bytes: number }[];
  };
  auditEvents: AuditEvent[];
  apiKeys: ApiKey[];
  webhooks: WebhookEndpoint[];
  reports: ReportSubscription[];
  securitySettings: SecuritySettings;
};

type Toast = { kind: "success" | "error"; message: string } | null;

const lifecycleOptions: LifecycleState[] = [
  "draft",
  "review",
  "approval",
  "issued",
  "verified",
  "revoked",
  "archived",
];

const navItems = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "certificates", label: "Lifecycle", icon: FileCheck2 },
  { id: "verification", label: "Verification", icon: QrCode },
  { id: "templates", label: "Templates", icon: LayoutTemplate },
  { id: "organizations", label: "Organizations", icon: Building2 },
  { id: "users", label: "Users & RBAC", icon: Users },
  { id: "storage", label: "Storage", icon: Database },
  { id: "automation", label: "API & Webhooks", icon: Webhook },
  { id: "reports", label: "Reports", icon: FileText },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "audit", label: "Audit", icon: Activity },
  { id: "docs", label: "Docs", icon: BookOpen },
] as const;

const roleLabel = (role?: string) => {
  if (role === "A") return "Administrator";
  if (role === "F") return "Operator";
  if (role === "S") return "Recipient";
  return "User";
};

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`;
};

const formatDate = (value?: string) =>
  value
    ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(
        new Date(value)
      )
    : "Not recorded";

const humanize = (value: string) =>
  value
    .replace(/[-_.]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const getErrorMessage = (error: unknown, fallback: string) => {
  if (
    typeof error === "object" &&
    error !== null &&
    "response" in error &&
    typeof (error as { response?: { data?: { message?: unknown } } }).response?.data
      ?.message === "string"
  ) {
    return (error as { response: { data: { message: string } } }).response.data.message;
  }

  return fallback;
};

function App() {
  const [session, setSession] = useState(() => Cookies.get("token") || "");
  const [loginState, setLoginState] = useState({ mid: "", password: "" });
  const [activeView, setActiveView] = useState<(typeof navItems)[number]["id"]>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(Boolean(session));
  const [toast, setToast] = useState<Toast>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const notify = useCallback((kind: "success" | "error", message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => setToast(null), 3600);
  }, []);

  const refresh = useCallback(async () => {
    if (!Cookies.get("token")) return;
    const api = createAxiosClient();
    setLoading(true);
    try {
      const response = await api.get<ApiResponse<Overview>>("/enterprise/overview");
      setOverview(response.data.data);
    } catch (error: unknown) {
      const status =
        typeof error === "object" && error !== null && "response" in error
          ? (error as { response?: { status?: number } }).response?.status
          : undefined;
      if (status === 401) {
        Cookies.remove("token");
        setSession("");
      }
      notify("error", getErrorMessage(error, "Could not load workspace"));
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (session) void refresh();
  }, [session, refresh]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    const api = createAxiosClient();
    setLoading(true);
    try {
      const response = await api.post<ApiResponse<{ token: string; role: string }>>("/auth", loginState);
      const token = response.data.data.token;
      if (!token || token === "Invalid") {
        notify("error", "This account must finish password setup before entering the workspace");
        return;
      }
      Cookies.set("token", token, { sameSite: "strict" });
      setSession(token);
      notify("success", "Signed in to DocsDepot");
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Invalid credentials"));
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    Cookies.remove("token");
    setSession("");
    setOverview(null);
  };

  if (!session) {
    return (
      <div className="auth-screen">
        <div className="auth-brand">
          <div className="brand-mark">DD</div>
          <div>
            <strong>DocsDepot</strong>
            <span>Certificate Lifecycle Management</span>
          </div>
        </div>
        <main className="auth-shell">
          <section className="auth-copy">
            <p className="eyebrow">Enterprise CLM platform</p>
            <h1>Issue, govern, verify, and audit credentials from one control plane.</h1>
            <p>
              A production workspace for organizations that need lifecycle states, private
              storage, public verification, RBAC, integrations, reporting, and defensible audit
              history.
            </p>
            <div className="auth-proof">
              <span><ShieldCheck size={16} /> Signed R2 storage</span>
              <span><QrCode size={16} /> QR verification</span>
              <span><Activity size={16} /> Audit-ready</span>
            </div>
          </section>
          <form className="login-panel" onSubmit={handleLogin}>
            <h2>Workspace sign in</h2>
            <label>
              Organization ID or user ID
              <input
                value={loginState.mid}
                onChange={(event) =>
                  setLoginState((current) => ({ ...current, mid: event.target.value }))
                }
                placeholder="admin@example.edu"
                autoComplete="username"
              />
            </label>
            <label>
              Password
              <input
                value={loginState.password}
                onChange={(event) =>
                  setLoginState((current) => ({ ...current, password: event.target.value }))
                }
                placeholder="Enter password"
                type="password"
                autoComplete="current-password"
              />
            </label>
            <button className="primary-button" type="submit" disabled={loading}>
              {loading ? <RefreshCw size={16} className="spin" /> : <Lock size={16} />}
              Sign in
            </button>
          </form>
        </main>
        <ToastMessage toast={toast} />
      </div>
    );
  }

  return (
    <div className="enterprise-app">
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">DD</div>
          <div>
            <strong>DocsDepot</strong>
            <span>Enterprise CLM</span>
          </div>
        </div>
        <nav>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={activeView === item.id ? "active" : ""}
                onClick={() => {
                  setActiveView(item.id);
                  setMenuOpen(false);
                }}
                type="button"
              >
                <Icon size={18} />
                {item.label}
              </button>
            );
          })}
        </nav>
        <button className="logout-button" onClick={logout} type="button">
          <LogOut size={17} /> Sign out
        </button>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} type="button">
            <Menu size={20} />
          </button>
          <div>
            <p className="eyebrow">Enterprise workspace</p>
            <h1>{navItems.find((item) => item.id === activeView)?.label}</h1>
          </div>
          <div className="topbar-actions">
            <button className="icon-button" onClick={refresh} type="button" title="Refresh data">
              <RefreshCw size={18} className={loading ? "spin" : ""} />
            </button>
            <button className="icon-button" type="button" title="Notifications">
              <Bell size={18} />
            </button>
          </div>
        </header>

        {loading && !overview ? (
          <div className="loading-state">
            <RefreshCw className="spin" size={24} />
            Loading enterprise workspace
          </div>
        ) : overview ? (
          <EnterpriseView
            activeView={activeView}
            overview={overview}
            refresh={refresh}
            notify={notify}
          />
        ) : (
          <EmptyState
            icon={<AlertTriangle size={28} />}
            title="Workspace unavailable"
            detail="The API did not return enterprise data for this account."
          />
        )}
      </main>

      {menuOpen ? <button className="scrim" onClick={() => setMenuOpen(false)} type="button" /> : null}
      <ToastMessage toast={toast} />
    </div>
  );
}

function EnterpriseView({
  activeView,
  overview,
  refresh,
  notify,
}: {
  activeView: string;
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  switch (activeView) {
    case "certificates":
      return <CertificateLifecycle overview={overview} refresh={refresh} notify={notify} />;
    case "verification":
      return <VerificationCenter certificates={overview.certificates} notify={notify} />;
    case "templates":
      return <Templates overview={overview} refresh={refresh} notify={notify} />;
    case "organizations":
      return <Organizations overview={overview} refresh={refresh} notify={notify} />;
    case "users":
      return <UsersRbac overview={overview} refresh={refresh} notify={notify} />;
    case "storage":
      return <StorageManagement overview={overview} refresh={refresh} notify={notify} />;
    case "automation":
      return <Automation overview={overview} refresh={refresh} notify={notify} />;
    case "reports":
      return <Reports overview={overview} refresh={refresh} notify={notify} />;
    case "security":
      return <Security overview={overview} refresh={refresh} notify={notify} />;
    case "audit":
      return <Audit overview={overview} />;
    case "docs":
      return <DocsSection overview={overview} />;
    default:
      return <OverviewDashboard overview={overview} />;
  }
}

function OverviewDashboard({ overview }: { overview: Overview }) {
  const lifecycleData = Object.entries(overview.lifecycleCounts).map(([name, value]) => ({
    name: humanize(name),
    value,
  }));

  return (
    <div className="view-stack">
      <section className="metric-grid">
        <Metric label="Organizations" value={overview.summary.organizations} icon={<Building2 size={18} />} />
        <Metric label="Certificates" value={overview.summary.certificates} icon={<FileCheck2 size={18} />} />
        <Metric label="Pending review" value={overview.summary.pendingReviews} icon={<AlertTriangle size={18} />} />
        <Metric label="Verification rate" value={`${overview.summary.verificationRate}%`} icon={<QrCode size={18} />} />
        <Metric label="Storage used" value={formatBytes(overview.summary.storageBytes)} icon={<Database size={18} />} />
        <Metric label="Integrations" value={overview.summary.activeApiKeys + overview.summary.activeWebhooks} icon={<Link2 size={18} />} />
      </section>

      <section className="two-column">
        <Panel title="Lifecycle throughput" action={<span className="panel-meta">Last 6 months</span>}>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={overview.monthly}>
                <defs>
                  <linearGradient id="issued" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.34} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#e5e7eb" vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} width={32} />
                <Tooltip />
                <Area type="monotone" dataKey="submitted" stroke="#64748b" fill="transparent" strokeWidth={2} />
                <Area type="monotone" dataKey="issued" stroke="#2563eb" fill="url(#issued)" strokeWidth={2} />
                <Area type="monotone" dataKey="verified" stroke="#16a34a" fill="transparent" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Credential states">
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={lifecycleData}>
                <CartesianGrid stroke="#e5e7eb" vertical={false} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11 }} />
                <YAxis tickLine={false} axisLine={false} width={28} />
                <Tooltip />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} fill="#0f766e" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </section>

      <section className="two-column">
        <Panel title="Recent certificate activity">
          <DataTable
            columns={["Certificate", "Recipient", "State", "Updated"]}
            rows={overview.certificates.slice(0, 7).map((certificate) => [
              certificate.name,
              certificate.user ? `${certificate.user.fname} ${certificate.user.lname}` : "Unassigned",
              <StatusPill key="state" value={certificate.lifecycleState || certificate.status} />,
              formatDate(certificate.updatedAt || certificate.createdAt),
            ])}
          />
        </Panel>
        <Panel title="Audit trail">
          <div className="activity-list">
            {overview.auditEvents.slice(0, 7).map((event) => (
              <div key={event._id} className="activity-item">
                <span><Activity size={15} /></span>
                <div>
                  <strong>{event.summary}</strong>
                  <small>{event.action} · {formatDate(event.createdAt)}</small>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </section>
    </div>
  );
}

function CertificateLifecycle({
  overview,
  refresh,
  notify,
}: {
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<"all" | LifecycleState>("all");
  const api = createAxiosClient();

  const filtered = useMemo(
    () =>
      overview.certificates.filter((certificate) => {
        const text = `${certificate.name} ${certificate.issuingOrganization} ${certificate.user?.fname || ""} ${certificate.user?.lname || ""}`.toLowerCase();
        return text.includes(query.toLowerCase()) && (state === "all" || (certificate.lifecycleState || "review") === state);
      }),
    [overview.certificates, query, state]
  );

  const transition = async (certificate: Certificate, lifecycleState: LifecycleState) => {
    try {
      await api.put(`/certificates/${certificate._id}/lifecycle`, { lifecycleState });
      notify("success", `${certificate.name} moved to ${humanize(lifecycleState)}`);
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not update certificate"));
    }
  };

  const remove = async (certificate: Certificate) => {
    if (!window.confirm(`Delete ${certificate.name}? This removes the certificate and its file metadata.`)) return;
    try {
      await api.delete(`/certificates/${certificate._id}`);
      notify("success", "Certificate deleted");
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not delete certificate"));
    }
  };

  return (
    <div className="view-stack">
      <Toolbar>
        <SearchBox value={query} onChange={setQuery} placeholder="Search certificates, recipients, issuers" />
        <select value={state} onChange={(event) => setState(event.target.value as "all" | LifecycleState)}>
          <option value="all">All states</option>
          {lifecycleOptions.map((option) => (
            <option key={option} value={option}>{humanize(option)}</option>
          ))}
        </select>
      </Toolbar>
      <Panel title="Certificate lifecycle queue" action={<span className="panel-meta">{filtered.length} records</span>}>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Certificate</th>
                <th>Recipient</th>
                <th>Issuer</th>
                <th>State</th>
                <th>Verification</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((certificate) => (
                <tr key={certificate._id}>
                  <td>
                    <strong>{certificate.name}</strong>
                    <small>{formatDate(certificate.createdAt)}</small>
                  </td>
                  <td>{certificate.user ? `${certificate.user.fname} ${certificate.user.lname}` : "Unassigned"}</td>
                  <td>{certificate.issuingOrganization}</td>
                  <td><StatusPill value={certificate.lifecycleState || certificate.status} /></td>
                  <td>{certificate.verificationCode || "Not issued"}</td>
                  <td>
                    <div className="row-actions">
                      <select
                        value={certificate.lifecycleState || "review"}
                        onChange={(event) => transition(certificate, event.target.value as LifecycleState)}
                      >
                        {lifecycleOptions.map((option) => (
                          <option key={option} value={option}>{humanize(option)}</option>
                        ))}
                      </select>
                      {certificate.uploadType === "file" ? (
                        <a className="icon-button" href={`${import.meta.env.VITE_API_URL}/certificates/${certificate._id}/download`} title="Download certificate">
                          <Download size={16} />
                        </a>
                      ) : null}
                      <button className="icon-button danger" onClick={() => remove(certificate)} type="button" title="Delete">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function VerificationCenter({
  certificates,
  notify,
}: {
  certificates: Certificate[];
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Certificate | null>(null);
  const api = createAxiosClient();
  const issued = certificates.filter((certificate) => certificate.verificationCode);

  const verify = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const response = await api.get<ApiResponse<Certificate>>(`/certificates/verify/${code.trim().toUpperCase()}`);
      setResult(response.data.data);
      notify("success", "Certificate verified");
    } catch (error: unknown) {
      setResult(null);
      notify("error", getErrorMessage(error, "Verification failed"));
    }
  };

  return (
    <div className="view-stack">
      <section className="verification-layout">
        <Panel title="Public verification">
          <form className="form-grid" onSubmit={verify}>
            <label>
              Verification code
              <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="DD-XXXXXXXXXXXX" />
            </label>
            <button className="primary-button" type="submit"><QrCode size={16} /> Verify</button>
          </form>
          {result ? (
            <div className="verification-result">
              <Check size={20} />
              <div>
                <strong>{result.name}</strong>
                <span>{result.user ? `${result.user.fname} ${result.user.lname}` : "Recipient"} · {humanize(result.lifecycleState || result.status)}</span>
              </div>
            </div>
          ) : null}
        </Panel>
        <Panel title="Issued credentials">
          <DataTable
            columns={["Code", "Certificate", "Recipient", "State"]}
            rows={issued.slice(0, 12).map((certificate) => [
              certificate.verificationCode || "",
              certificate.name,
              certificate.user ? `${certificate.user.fname} ${certificate.user.lname}` : "Unassigned",
              <StatusPill key="state" value={certificate.lifecycleState || certificate.status} />,
            ])}
          />
        </Panel>
      </section>
    </div>
  );
}

function Templates({
  overview,
  refresh,
  notify,
}: {
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const api = createAxiosClient();
  const [form, setForm] = useState({ name: "", category: "completion", status: "draft", layout: "formal", accentColor: "#2563eb" });

  const create = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api.post("/enterprise/templates", form);
      setForm({ name: "", category: "completion", status: "draft", layout: "formal", accentColor: "#2563eb" });
      notify("success", "Template created");
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not create template"));
    }
  };

  return (
    <CrudLayout
      title="Certificate templates"
      form={
        <form className="form-grid" onSubmit={create}>
          <label>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Workplace Safety Completion" /></label>
          <label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}><option value="completion">Completion</option><option value="achievement">Achievement</option><option value="compliance">Compliance</option><option value="training">Training</option></select></label>
          <label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="active">Active</option></select></label>
          <label>Accent<input type="color" value={form.accentColor} onChange={(event) => setForm({ ...form, accentColor: event.target.value })} /></label>
          <button className="primary-button" type="submit"><Plus size={16} /> Create template</button>
        </form>
      }
    >
      <div className="card-grid">
        {overview.templates.map((template) => (
          <div className="item-card" key={template._id}>
            <span className="swatch" style={{ background: template.design?.accentColor || "#2563eb" }} />
            <strong>{template.name}</strong>
            <p>{humanize(template.category)} · {template.design?.layout || "formal"}</p>
            <StatusPill value={template.status} />
          </div>
        ))}
      </div>
    </CrudLayout>
  );
}

function Organizations({
  overview,
  refresh,
  notify,
}: {
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const api = createAxiosClient();
  const [form, setForm] = useState({ name: "", domain: "", type: "enterprise", plan: "starter", seatLimit: 25 });

  const create = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api.post("/enterprise/organizations", form);
      setForm({ name: "", domain: "", type: "enterprise", plan: "starter", seatLimit: 25 });
      notify("success", "Organization created");
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not create organization"));
    }
  };

  return (
    <CrudLayout
      title="Organizations and tenants"
      form={
        <form className="form-grid" onSubmit={create}>
          <label>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Acme University" /></label>
          <label>Domain<input value={form.domain} onChange={(event) => setForm({ ...form, domain: event.target.value })} placeholder="acme.edu" /></label>
          <label>Type<select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option value="enterprise">Enterprise</option><option value="university">University</option><option value="school">School</option><option value="corporate">Corporate</option><option value="government">Government</option></select></label>
          <label>Plan<select value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value })}><option value="starter">Starter</option><option value="growth">Growth</option><option value="enterprise">Enterprise</option></select></label>
          <button className="primary-button" type="submit"><Plus size={16} /> Create organization</button>
        </form>
      }
    >
      <DataTable
        columns={["Organization", "Domain", "Type", "Plan", "Status", "Updated"]}
        rows={overview.organizations.map((organization) => [
          organization.name,
          organization.domain || "Not set",
          humanize(organization.type),
          humanize(organization.billing?.plan || "starter"),
          <StatusPill key="status" value={organization.status} />,
          formatDate(organization.updatedAt),
        ])}
      />
    </CrudLayout>
  );
}

function UsersRbac({
  overview,
  refresh,
  notify,
}: {
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const api = createAxiosClient();

  const resetPassword = async (user: User) => {
    try {
      const response = await api.post<ApiResponse<{ password?: string }>>("/user/reset", { mid: user.mid });
      notify("success", response.data.data?.password ? `Temporary password: ${response.data.data.password}` : "Password reset");
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not reset password"));
    }
  };

  return (
    <div className="view-stack">
      <section className="metric-grid">
        <Metric label="Admins" value={overview.userCounts.admins} icon={<ShieldCheck size={18} />} />
        <Metric label="Operators" value={overview.userCounts.operators} icon={<Users size={18} />} />
        <Metric label="Recipients" value={overview.userCounts.recipients} icon={<FileCheck2 size={18} />} />
      </section>
      <Panel title="Users and RBAC">
        <DataTable
          columns={["Name", "Identifier", "Email", "Role", "Permissions", "Action"]}
          rows={overview.users.map((user) => [
            `${user.fname} ${user.lname}`,
            user.mid,
            user.social?.email || "Not set",
            roleLabel(user.role),
            user.permissions?.length ? user.permissions.join(", ") : "Default",
            <button key="reset" className="ghost-button" onClick={() => resetPassword(user)} type="button"><KeyRound size={15} /> Reset</button>,
          ])}
        />
      </Panel>
    </div>
  );
}

function StorageManagement({
  overview,
  refresh,
  notify,
}: {
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const api = createAxiosClient();
  const pieData = overview.storage.byPurpose.map((item) => ({ name: humanize(item.purpose), value: item.bytes }));
  const colors = ["#2563eb", "#0f766e", "#9333ea", "#ea580c", "#475569", "#16a34a"];

  const remove = async (object: StoredObject) => {
    if (!window.confirm(`Delete ${object.originalName} from storage?`)) return;
    try {
      await api.delete(`/storage/${object._id}`);
      notify("success", "Object deleted");
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not delete object"));
    }
  };

  return (
    <section className="two-column">
      <Panel title="R2 storage usage" action={<span className="panel-meta">{formatBytes(overview.storage.totalBytes)}</span>}>
        <div className="chart-box">
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3}>
                {pieData.map((item, index) => <Cell key={item.name} fill={colors[index % colors.length]} />)}
              </Pie>
              <Tooltip formatter={(value) => formatBytes(Number(value))} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <Panel title="Stored objects">
        <DataTable
          columns={["File", "Purpose", "Type", "Size", "Action"]}
          rows={overview.storage.objects.map((object) => [
            object.originalName,
            humanize(object.purpose),
            object.contentType,
            formatBytes(object.size),
            <button key="delete" className="icon-button danger" onClick={() => remove(object)} type="button"><Trash2 size={15} /></button>,
          ])}
        />
      </Panel>
    </section>
  );
}

function Automation({
  overview,
  refresh,
  notify,
}: {
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const api = createAxiosClient();
  const [apiName, setApiName] = useState("");
  const [webhook, setWebhook] = useState({ name: "", url: "" });

  const createApiKey = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const response = await api.post<ApiResponse<ApiKey & { secret: string }>>("/enterprise/api-keys", { name: apiName || "Production API key" });
      await navigator.clipboard?.writeText(response.data.data.secret);
      notify("success", "API key created and copied");
      setApiName("");
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not create API key"));
    }
  };

  const createWebhook = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api.post("/enterprise/webhooks", webhook);
      notify("success", "Webhook created");
      setWebhook({ name: "", url: "" });
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not create webhook"));
    }
  };

  return (
    <section className="two-column">
      <Panel title="API keys">
        <form className="inline-form" onSubmit={createApiKey}>
          <input value={apiName} onChange={(event) => setApiName(event.target.value)} placeholder="Production API key" />
          <button className="primary-button" type="submit"><KeyRound size={16} /> Create</button>
        </form>
        <DataTable
          columns={["Name", "Prefix", "Scopes", "Status"]}
          rows={overview.apiKeys.map((key) => [key.name, key.keyPrefix, key.scopes.join(", "), <StatusPill key="status" value={key.status} />])}
        />
      </Panel>
      <Panel title="Webhooks">
        <form className="inline-form stacked" onSubmit={createWebhook}>
          <input value={webhook.name} onChange={(event) => setWebhook({ ...webhook, name: event.target.value })} placeholder="Credential events" />
          <input value={webhook.url} onChange={(event) => setWebhook({ ...webhook, url: event.target.value })} placeholder="https://example.com/webhooks/docsdepot" />
          <button className="primary-button" type="submit"><Webhook size={16} /> Add webhook</button>
        </form>
        <DataTable
          columns={["Name", "URL", "Events", "Status"]}
          rows={overview.webhooks.map((hook) => [hook.name, hook.url, hook.events.length, <StatusPill key="status" value={hook.status} />])}
        />
      </Panel>
    </section>
  );
}

function Reports({
  overview,
  refresh,
  notify,
}: {
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const api = createAxiosClient();
  const [form, setForm] = useState({ name: "", reportType: "certificate-lifecycle", cadence: "weekly", format: "csv", recipients: "" });

  const create = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api.post("/enterprise/reports", {
        ...form,
        recipients: form.recipients.split(",").map((item) => item.trim()).filter(Boolean),
      });
      notify("success", "Report subscription created");
      setForm({ name: "", reportType: "certificate-lifecycle", cadence: "weekly", format: "csv", recipients: "" });
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not create report"));
    }
  };

  return (
    <CrudLayout
      title="Reports and exports"
      form={
        <form className="form-grid" onSubmit={create}>
          <label>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Weekly lifecycle report" /></label>
          <label>Type<select value={form.reportType} onChange={(event) => setForm({ ...form, reportType: event.target.value })}><option value="certificate-lifecycle">Lifecycle</option><option value="verification">Verification</option><option value="storage">Storage</option><option value="audit">Audit</option></select></label>
          <label>Cadence<select value={form.cadence} onChange={(event) => setForm({ ...form, cadence: event.target.value })}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
          <label>Recipients<input value={form.recipients} onChange={(event) => setForm({ ...form, recipients: event.target.value })} placeholder="ops@example.com, compliance@example.com" /></label>
          <button className="primary-button" type="submit"><Plus size={16} /> Schedule report</button>
        </form>
      }
    >
      <DataTable
        columns={["Report", "Type", "Cadence", "Format", "Recipients", "Status"]}
        rows={overview.reports.map((report) => [report.name, humanize(report.reportType), humanize(report.cadence), report.format.toUpperCase(), report.recipients.length, <StatusPill key="status" value={report.status} />])}
      />
    </CrudLayout>
  );
}

function Security({
  overview,
  refresh,
  notify,
}: {
  overview: Overview;
  refresh: () => Promise<void>;
  notify: (kind: "success" | "error", message: string) => void;
}) {
  const api = createAxiosClient();
  const [settings, setSettings] = useState({
    ...overview.securitySettings,
    ipAllowlist: overview.securitySettings.ipAllowlist.join(", "),
  });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api.put("/enterprise/security", {
        ...settings,
        ipAllowlist: settings.ipAllowlist.split(",").map((item) => item.trim()).filter(Boolean),
      });
      notify("success", "Security settings saved");
      await refresh();
    } catch (error: unknown) {
      notify("error", getErrorMessage(error, "Could not save security settings"));
    }
  };

  return (
    <Panel title="Security and compliance controls">
      <form className="security-form" onSubmit={save}>
        <Toggle label="Require MFA" checked={settings.mfaRequired} onChange={(value) => setSettings({ ...settings, mfaRequired: value })} />
        <Toggle label="Public verification" checked={settings.publicVerificationEnabled} onChange={(value) => setSettings({ ...settings, publicVerificationEnabled: value })} />
        <Toggle label="Webhook signing" checked={settings.webhookSigningRequired} onChange={(value) => setSettings({ ...settings, webhookSigningRequired: value })} />
        <label>Password rotation days<input type="number" value={settings.passwordRotationDays} onChange={(event) => setSettings({ ...settings, passwordRotationDays: Number(event.target.value) })} /></label>
        <label>Session timeout minutes<input type="number" value={settings.sessionTimeoutMinutes} onChange={(event) => setSettings({ ...settings, sessionTimeoutMinutes: Number(event.target.value) })} /></label>
        <label>Audit retention days<input type="number" value={settings.auditRetentionDays} onChange={(event) => setSettings({ ...settings, auditRetentionDays: Number(event.target.value) })} /></label>
        <label className="wide">IP allowlist<input value={settings.ipAllowlist} onChange={(event) => setSettings({ ...settings, ipAllowlist: event.target.value })} placeholder="203.0.113.10, 198.51.100.0/24" /></label>
        <button className="primary-button" type="submit"><Settings size={16} /> Save settings</button>
      </form>
    </Panel>
  );
}

function Audit({ overview }: { overview: Overview }) {
  return (
    <Panel title="Audit log">
      <DataTable
        columns={["Time", "Actor", "Action", "Entity", "Summary"]}
        rows={overview.auditEvents.map((event) => [
          formatDate(event.createdAt),
          event.actor ? `${event.actor.fname} ${event.actor.lname}` : "System",
          event.action,
          humanize(event.entityType),
          event.summary,
        ])}
      />
    </Panel>
  );
}

function DocsSection({ overview }: { overview: Overview }) {
  const workflowChecks = [
    {
      label: "Authentication",
      status: "Implemented",
      detail: "Workspace access uses the existing JWT login flow and protected enterprise APIs.",
    },
    {
      label: "Certificate lifecycle",
      status: "Implemented",
      detail: "Admins can move credentials through draft, review, approval, issued, verified, revoked, and archived states.",
    },
    {
      label: "Public verification",
      status: "Implemented",
      detail: "Verification codes resolve through the certificate verification endpoint and write audit events.",
    },
    {
      label: "Private storage",
      status: "Implemented",
      detail: "File objects use the existing Cloudflare R2 service, signed URLs, MIME checks, size checks, and secure deletion metadata.",
    },
    {
      label: "Tenant model",
      status: "Ready for rollout",
      detail: "Organizations are persisted and visible, but strict tenant-level data scoping should be enforced before multi-customer production.",
    },
    {
      label: "Billing",
      status: "Architecture ready",
      detail: "Plans and limits are modeled on organizations; payment collection and invoice workflows are not connected yet.",
    },
    {
      label: "Notifications",
      status: "Partial",
      detail: "Audit and activity are recorded; outbound email/in-app notification delivery needs a provider such as Resend before launch.",
    },
    {
      label: "Enterprise SSO",
      status: "Not connected",
      detail: "Password login works today; SAML/OIDC SSO should be added for larger enterprise customers.",
    },
  ];

  return (
    <div className="docs-layout">
      <Panel title="DocsDepot operating guide">
        <div className="docs-hero">
          <BookOpen size={30} />
          <div>
            <p className="eyebrow">A to Z platform usage</p>
            <h2>Run the full certificate lifecycle from tenant setup to verification audit.</h2>
            <p>
              Follow this sequence when onboarding an organization, issuing credentials, storing files,
              verifying certificates, and operating DocsDepot as a SaaS control plane.
            </p>
          </div>
        </div>
      </Panel>

      <section className="docs-grid">
        <Panel title="1. Sign in and orient the workspace">
          <ol className="docs-steps">
            <li>Open the DocsDepot URL and sign in with an administrator account.</li>
            <li>Use Overview first to confirm live counts for organizations, users, certificates, storage, and integrations.</li>
            <li>Use Refresh in the top bar after imports, lifecycle changes, or integration updates.</li>
            <li>Use Audit whenever you need to confirm who changed what and when.</li>
          </ol>
        </Panel>

        <Panel title="2. Create the organization">
          <ol className="docs-steps">
            <li>Go to Organizations.</li>
            <li>Enter the tenant name, domain, organization type, and plan.</li>
            <li>Select Create organization. The tenant is saved to the backend and appears in the tenant table.</li>
            <li>Use status, plan, seat limits, certificate limits, and verification settings as the tenant governance baseline.</li>
          </ol>
        </Panel>

        <Panel title="3. Configure security">
          <ol className="docs-steps">
            <li>Go to Security.</li>
            <li>Set MFA policy, session timeout, password rotation, public verification, webhook signing, and audit retention.</li>
            <li>Add IP ranges to the allowlist when the customer requires network restrictions.</li>
            <li>Select Save settings. The security record is persisted and audited.</li>
          </ol>
        </Panel>

        <Panel title="4. Prepare templates">
          <ol className="docs-steps">
            <li>Go to Templates.</li>
            <li>Create templates for each credential type such as completion, compliance, training, or achievement.</li>
            <li>Set the template status to Draft while designing and Active when issuance teams can use it.</li>
            <li>Attach template assets through Storage when branded source files or generated PDFs are required.</li>
          </ol>
        </Panel>

        <Panel title="5. Add users and RBAC">
          <ol className="docs-steps">
            <li>Use Users & RBAC to review administrators, operators, and recipients.</li>
            <li>Use Reset only when an account needs a temporary password reset.</li>
            <li>Use backend user import endpoints for bulk users when onboarding large cohorts.</li>
            <li>Keep administrator access narrow; operators should only receive permissions needed for issuance and review.</li>
          </ol>
        </Panel>

        <Panel title="6. Upload and store credential files">
          <ol className="docs-steps">
            <li>Use the certificate upload workflow or storage API to put PDFs, images, avatars, exports, and template assets into R2.</li>
            <li>DocsDepot validates MIME type and file size according to storage purpose.</li>
            <li>Use Storage to inspect uploaded objects, purpose, content type, size, and object status.</li>
            <li>Use delete only for objects that should be securely removed and marked deleted.</li>
          </ol>
        </Panel>

        <Panel title="7. Review and issue certificates">
          <ol className="docs-steps">
            <li>Go to Lifecycle.</li>
            <li>Search by certificate, issuer, or recipient and filter by lifecycle state.</li>
            <li>Move records from Review to Approval when the credential is valid.</li>
            <li>Move records to Issued to generate the verification code and mark the credential approved.</li>
            <li>Use Revoked for invalid credentials and Archived for retained historical records.</li>
          </ol>
        </Panel>

        <Panel title="8. Verify certificates">
          <ol className="docs-steps">
            <li>Go to Verification.</li>
            <li>Enter a verification code such as DD-XXXXXXXXXXXX.</li>
            <li>Select Verify. Valid issued credentials return recipient and certificate details.</li>
            <li>Failed or revoked verification attempts return errors and are recorded in audit history.</li>
          </ol>
        </Panel>

        <Panel title="9. Connect integrations">
          <ol className="docs-steps">
            <li>Go to API & Webhooks.</li>
            <li>Create API keys for trusted systems that need certificate or verification access.</li>
            <li>Copy the generated key immediately; only the prefix is shown later.</li>
            <li>Add HTTPS webhook endpoints for certificate.issued, certificate.revoked, and certificate.verified events.</li>
          </ol>
        </Panel>

        <Panel title="10. Schedule reports and operate">
          <ol className="docs-steps">
            <li>Go to Reports.</li>
            <li>Create lifecycle, verification, storage, or audit report subscriptions.</li>
            <li>Add recipients as comma-separated email addresses and choose the cadence.</li>
            <li>Use Overview and Audit daily to monitor throughput, risk, storage, and operational changes.</li>
          </ol>
        </Panel>
      </section>

      <Panel title="Recommended SaaS workflow">
        <div className="workflow-strip">
          {[
            "Tenant",
            "Security",
            "Users",
            "Templates",
            "Storage",
            "Review",
            "Issue",
            "Verify",
            "Integrate",
            "Audit",
          ].map((item, index) => (
            <div key={item} className="workflow-step">
              <span>{index + 1}</span>
              <strong>{item}</strong>
            </div>
          ))}
        </div>
        <p className="docs-note">
          This sequence is suitable for an enterprise SaaS certificate platform because tenant
          governance, security controls, credential operations, verification, integrations, and
          auditability happen in that order. The product now supports this path end to end for the
          core lifecycle; stricter tenant isolation, SSO, billing collection, and outbound
          notification delivery are the main production hardening items before selling to multiple
          unrelated customers.
        </p>
      </Panel>

      <Panel title="Current readiness check">
        <div className="readiness-grid">
          {workflowChecks.map((item) => (
            <div key={item.label} className="readiness-card">
              <div>
                <strong>{item.label}</strong>
                <StatusPill value={item.status} />
              </div>
              <p>{item.detail}</p>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Live workspace indicators">
        <section className="metric-grid">
          <Metric label="Organizations" value={overview.summary.organizations} icon={<Building2 size={18} />} />
          <Metric label="Users" value={overview.summary.users} icon={<Users size={18} />} />
          <Metric label="Certificates" value={overview.summary.certificates} icon={<FileCheck2 size={18} />} />
          <Metric label="Pending review" value={overview.summary.pendingReviews} icon={<AlertTriangle size={18} />} />
          <Metric label="Storage" value={formatBytes(overview.summary.storageBytes)} icon={<Database size={18} />} />
          <Metric label="Audit events" value={overview.auditEvents.length} icon={<Activity size={18} />} />
        </section>
      </Panel>
    </div>
  );
}

function CrudLayout({ title, form, children }: { title: string; form: ReactNode; children: ReactNode }) {
  return (
    <section className="two-column">
      <Panel title={`Create ${title.toLowerCase()}`}>{form}</Panel>
      <Panel title={title}>{children}</Panel>
    </section>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function Metric({ label, value, icon }: { label: string; value: ReactNode; icon: ReactNode }) {
  return (
    <section className="metric">
      <span>{icon}</span>
      <div>
        <strong>{value}</strong>
        <small>{label}</small>
      </div>
    </section>
  );
}

function Toolbar({ children }: { children: ReactNode }) {
  return <div className="toolbar">{children}</div>;
}

function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search-box">
      <Search size={16} />
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

function DataTable({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  if (!rows.length) {
    return (
      <EmptyState
        icon={<Archive size={24} />}
        title="No records yet"
        detail="Create or import records to populate this workspace."
      />
    );
  }

  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatusPill({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  return <span className={`status-pill ${normalized}`}>{humanize(value)}</span>;
}

function EmptyState({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return (
    <div className="empty-state">
      {icon}
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="toggle-row">
      <span>{label}</span>
      <button className={checked ? "toggle on" : "toggle"} onClick={() => onChange(!checked)} type="button">
        <span />
      </button>
    </label>
  );
}

function ToastMessage({ toast }: { toast: Toast }) {
  return toast ? (
    <div className={`toast ${toast.kind}`}>
      {toast.kind === "success" ? <Check size={16} /> : <X size={16} />}
      {toast.message}
    </div>
  ) : null;
}

export default App;

