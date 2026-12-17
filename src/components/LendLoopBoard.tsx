"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Hammer,
  KeyRound,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Webhook,
  Wrench,
  X,
} from "lucide-react";
import {
  INITIAL_REQUESTS,
  INITIAL_TOOLS,
  INITIAL_WEBHOOK_LOGS,
  PREVIEW_PROFILES,
  type AppRole,
  type BorrowRequestItem,
  type ToolCategory,
  type ToolCondition,
  type ToolItem,
  type WebhookLogItem,
} from "@/lib/demoStore";

const CATEGORIES: ("All" | ToolCategory)[] = [
  "All",
  "Power Tools",
  "Gardening",
  "Kitchen",
  "Camping",
  "Auto & Bike",
];

type TabKey = "board" | "requests" | "admin";

export function LendLoopBoard({ hasLiveBackend }: { hasLiveBackend: boolean }) {
  const [role, setRole] = useState<AppRole>("user");
  const [tab, setTab] = useState<TabKey>("board");
  const [category, setCategory] = useState<"All" | ToolCategory>("All");
  const [query, setQuery] = useState("");

  const [tools, setTools] = useState<ToolItem[]>(INITIAL_TOOLS);
  const [requests, setRequests] = useState<BorrowRequestItem[]>(INITIAL_REQUESTS);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLogItem[]>(INITIAL_WEBHOOK_LOGS);
  const [toast, setToast] = useState<string | null>(null);

  // Borrow modal state
  const [borrowTarget, setBorrowTarget] = useState<ToolItem | null>(null);
  const [startDate, setStartDate] = useState("2026-12-19");
  const [dueDate, setDueDate] = useState("2026-12-22");
  const [borrowNote, setBorrowNote] = useState("");

  // List tool modal state
  const [listModalOpen, setListModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<ToolCategory>("Power Tools");
  const [newCondition, setNewCondition] = useState<ToolCondition>("Like New");
  const [newZone, setNewZone] = useState("Oakwood North · Zone A");
  const [newDeposit, setNewDeposit] = useState("No cash deposit — neighbor ID check");

  const currentUser = PREVIEW_PROFILES[role];

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }

  const visibleTools = useMemo(() => {
    return tools.filter((t) => {
      if (role !== "admin" && t.status === "paused") return false;
      const okCat = category === "All" || t.category === category;
      const okQuery =
        !query.trim() ||
        t.title.toLowerCase().includes(query.toLowerCase()) ||
        t.pickupZone.toLowerCase().includes(query.toLowerCase());
      return okCat && okQuery;
    });
  }, [tools, role, category, query]);

  function handleCreateTool(e: React.FormEvent) {
    e.preventDefault();
    if (newTitle.trim().length < 5) {
      notify("Please enter a descriptive tool name (min 5 chars).");
      return;
    }

    const created: ToolItem = {
      id: `tool_${Date.now().toString().slice(-4)}`,
      ownerId: currentUser.id,
      ownerName: currentUser.displayName.split(" (")[0],
      title: newTitle.trim(),
      category: newCategory,
      condition: newCondition,
      depositNote: newDeposit.trim() || "Porch pickup in shared neighborhood zone",
      status: "available",
      pickupZone: newZone.trim(),
      createdAt: new Date().toISOString().slice(0, 10),
    };

    setTools((prev) => [created, ...prev]);
    setNewTitle("");
    setListModalOpen(false);
    notify(`Listed "${created.title}" in ${created.pickupZone}.`);
  }

  function handleBorrowSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!borrowTarget) return;

    const reqId = `req_${Date.now().toString().slice(-4)}`;
    const nowStamp = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";

    const newReq: BorrowRequestItem = {
      id: reqId,
      toolId: borrowTarget.id,
      toolTitle: borrowTarget.title,
      borrowerId: currentUser.id,
      borrowerName: currentUser.displayName.split(" (")[0],
      ownerId: borrowTarget.ownerId,
      ownerName: borrowTarget.ownerName,
      startDate,
      dueDate,
      status: "pending",
      note: borrowNote.trim() || "Careful residential use; will return clean on time.",
      notificationDeliveredAt: nowStamp,
      createdAt: new Date().toISOString().slice(0, 10),
    };

    const newWebhookLog: WebhookLogItem = {
      idempotencyKey: `01-borrow-notification:${reqId}`,
      workflowName: "01-borrow-request-notification",
      requestId: reqId,
      status: "processed",
      signatureValid: true,
      processedAt: nowStamp,
    };

    setRequests((prev) => [newReq, ...prev]);
    setWebhookLogs((prev) => [newWebhookLog, ...prev]);
    setBorrowTarget(null);
    setBorrowNote("");
    notify(
      `Borrow request ${reqId} created & HMAC-signed webhook dispatched to n8n Workflow 01.`,
    );
  }

  function handleDecision(req: BorrowRequestItem, decision: "approved" | "declined" | "returned") {
    const canAct = role === "admin" || req.ownerId === currentUser.id;
    if (!canAct) {
      notify("Forbidden: Only the tool owner or Community Admin can change request status.");
      return;
    }

    setRequests((prev) =>
      prev.map((r) => (r.id === req.id ? { ...r, status: decision } : r)),
    );

    if (decision === "approved") {
      setTools((prev) =>
        prev.map((t) => (t.id === req.toolId ? { ...t, status: "borrowed" } : t)),
      );
    } else if (decision === "returned") {
      setTools((prev) =>
        prev.map((t) => (t.id === req.toolId ? { ...t, status: "available" } : t)),
      );
    }

    notify(`Request ${req.id} marked ${decision}.`);
  }

  function handleAdminTogglePause(tool: ToolItem) {
    if (role !== "admin") {
      notify("Forbidden: Admin role required to moderate community listings.");
      return;
    }
    const nextStatus = tool.status === "paused" ? "available" : "paused";
    setTools((prev) =>
      prev.map((t) => (t.id === tool.id ? { ...t, status: nextStatus } : t)),
    );
    notify(`Moderation: "${tool.title}" set to ${nextStatus}.`);
  }

  function simulateIdempotentOverdueRun() {
    if (role !== "admin") return;
    const targetReq = requests.find((r) => r.status === "overdue" || r.status === "approved");
    const targetId = targetReq?.id ?? "req_101";
    const dayBucket = new Date().toISOString().slice(0, 10);
    const key = `02-daily-overdue:${targetId}:${dayBucket}`;
    const alreadyExists = webhookLogs.some((l) => l.idempotencyKey === key);
    const stamp = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";

    setWebhookLogs((prev) => [
      {
        idempotencyKey: key,
        workflowName: "02-daily-overdue-reminders",
        requestId: targetId,
        status: alreadyExists ? "duplicate_ignored" : "processed",
        signatureValid: true,
        processedAt: stamp,
      },
      ...prev,
    ]);

    if (alreadyExists) {
      notify(`Idempotency guard: duplicate callback for ${key} safely ignored.`);
    } else {
      notify(`HMAC-verified callback processed for ${key}. Click again to test deduplication!`);
    }
  }

  const overdueCount = requests.filter((r) => r.status === "overdue").length;
  const pendingCount = requests.filter((r) => r.status === "pending").length;

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#161816]">
      {/* Security & Stack Strip */}
      <div className="border-b border-[#E3E0D6] bg-[#161816] px-4 py-2 text-center text-[11px] text-[#D7D4C8]">
        <span>
          <strong className="text-white">LendLoop</strong> · Next.js App Router + TypeScript + Clerk
          RBAC + Convex + HMAC-Signed n8n Workflows ·{" "}
          <span className="text-[#6EE7B7]">
            {hasLiveBackend ? "Connected to Clerk & Convex" : "Interactive Local Preview Mode"}
          </span>
        </span>
      </div>

      {/* Top Nav Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E2D8] bg-[#F7F6F2]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B5E3F] text-white shadow-sm">
              <Hammer className="h-5 w-5" />
            </div>
            <div>
              <p className="text-lg font-extrabold leading-none tracking-tight text-[#161816]">
                LendLoop
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[#60645E]">
                Neighborhood Tool Commons · Oakwood
              </p>
            </div>
          </div>

          {/* RBAC Preview Switcher */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-full border border-[#DDD9CE] bg-white p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setRole("user");
                  if (tab === "admin") setTab("board");
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition-colors cursor-pointer ${
                  role === "user" ? "bg-[#161816] text-white" : "text-[#60645E] hover:text-[#161816]"
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Neighbor (`user`)</span>
              </button>
              <button
                type="button"
                onClick={() => setRole("admin")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition-colors cursor-pointer ${
                  role === "admin"
                    ? "bg-[#1B5E3F] text-white"
                    : "text-[#60645E] hover:text-[#161816]"
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Admin (`admin`)</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setListModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1B5E3F] px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#144730] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>List a Tool</span>
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="mx-auto max-w-6xl px-5 pt-4">
          <div className="flex items-center justify-between rounded-xl border border-[#1B5E3F]/30 bg-[#E8F4ED] px-4 py-2.5 text-xs font-semibold text-[#13422C]">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#1B5E3F]" />
              {toast}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-[#13422C] hover:opacity-70 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Hero Overview + Metrics */}
      <section className="mx-auto max-w-6xl px-5 pt-8 pb-6">
        <div className="grid gap-6 rounded-3xl border border-[#E3E0D6] bg-white p-6 shadow-sm lg:grid-cols-[1.4fr_1fr] lg:p-8">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4E6DA] bg-[#EFF7F2] px-3 py-1 text-[11px] font-semibold text-[#1B5E3F]">
              <Lock className="h-3 w-3" /> Data-Minimized · Zone Pickup Only (No Street Addresses)
            </span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-[#161816] sm:text-4xl">
              Borrow Neighbor Tools Safely. Zero Dormant Garage Gear.
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#575B54]">
              Verified neighbors browse local tools by zone, submit borrow requests that trigger
              HMAC-signed n8n notifications, and receive automated daily overdue reminders with
              idempotent Convex write-backs.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 self-center">
            <div className="rounded-2xl border border-[#E6E3DA] bg-[#FAF9F6] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6A6E67]">
                Listed Tools
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#161816]">{visibleTools.length}</p>
            </div>
            <div className="rounded-2xl border border-[#E6E3DA] bg-[#FAF9F6] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6A6E67]">
                Pending
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#1B5E3F]">{pendingCount}</p>
            </div>
            <div className="rounded-2xl border border-[#F5D0B5] bg-[#FFF8F2] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A3412]">
                Overdue
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[#C2410C]">{overdueCount}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Navigation Tabs */}
      <section className="mx-auto max-w-6xl px-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E0D6] pb-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab("board")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                tab === "board"
                  ? "bg-[#161816] text-white"
                  : "border border-[#DDD9CE] bg-white text-[#575B54] hover:text-[#161816]"
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Tool Board ({visibleTools.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("requests")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                tab === "requests"
                  ? "bg-[#161816] text-white"
                  : "border border-[#DDD9CE] bg-white text-[#575B54] hover:text-[#161816]"
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Requests &amp; Loans ({requests.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (role !== "admin") {
                  notify("RBAC Blocked: Switch to Admin (`admin`) to access moderation & n8n logs.");
                  return;
                }
                setTab("admin");
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                tab === "admin"
                  ? "bg-[#1B5E3F] text-white"
                  : role === "admin"
                    ? "border border-[#1B5E3F]/40 bg-[#EFF7F2] text-[#1B5E3F]"
                    : "border border-[#E5E2D8] bg-[#F1EFE9] text-[#8E928B]"
              }`}
            >
              {role === "admin" ? (
                <Webhook className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              <span>Admin &amp; n8n Logs</span>
            </button>
          </div>

          <span className="text-xs text-[#60645E]">
            Active session: <strong>{currentUser.displayName}</strong> ·{" "}
            {currentUser.neighborhoodZone}
          </span>
        </div>
      </section>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-5 pt-6 pb-20">
        {tab === "board" && (
          <>
            <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="relative max-w-md flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7A7E77]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search drill, pressure washer, zone..."
                  className="w-full rounded-xl border border-[#DDD9CE] bg-white py-2.5 pr-4 pl-10 text-sm text-[#161816] focus:border-[#1B5E3F] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      category === cat
                        ? "bg-[#1B5E3F] text-white"
                        : "border border-[#DDD9CE] bg-white text-[#575B54] hover:border-[#161816]"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {visibleTools.map((tool) => {
                const isOwn = tool.ownerId === currentUser.id;
                return (
                  <article
                    key={tool.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#E3E0D6] bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-[#F2F0E8] px-2.5 py-1 text-[11px] font-semibold text-[#4B4E48]">
                          {tool.category} · {tool.condition}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            tool.status === "available"
                              ? "bg-[#E8F4ED] text-[#1B5E3F]"
                              : tool.status === "borrowed"
                                ? "bg-[#FEF3C7] text-[#B45309]"
                                : "bg-[#F3F4F6] text-[#6B7280]"
                          }`}
                        >
                          {tool.status}
                        </span>
                      </div>

                      <h2 className="mt-3 text-base font-bold leading-snug text-[#161816]">
                        {tool.title}
                      </h2>

                      <p className="mt-2 inline-flex items-center gap-1 text-xs text-[#60645E]">
                        <MapPin className="h-3.5 w-3.5 text-[#1B5E3F]" />
                        {tool.pickupZone}
                      </p>

                      <p className="mt-2 rounded-xl border border-[#EFECE3] bg-[#FAF9F6] p-2.5 text-xs text-[#575B54]">
                        {tool.depositNote}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EFECE3] pt-3.5">
                      <span className="text-xs font-medium text-[#60645E]">
                        Owner: <strong className="text-[#161816]">{tool.ownerName}</strong>
                      </span>

                      <div className="flex items-center gap-2">
                        {role === "admin" && (
                          <button
                            type="button"
                            onClick={() => handleAdminTogglePause(tool)}
                            className="rounded-lg border border-[#DDD9CE] px-2.5 py-1.5 text-[11px] font-semibold text-[#575B54] hover:border-[#161816] cursor-pointer"
                          >
                            {tool.status === "paused" ? "Restore" : "Pause"}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={tool.status !== "available" || isOwn}
                          onClick={() => setBorrowTarget(tool)}
                          className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                            tool.status === "available" && !isOwn
                              ? "bg-[#161816] text-white hover:bg-[#1B5E3F] cursor-pointer"
                              : "bg-[#EAE7DD] text-[#8E928B] cursor-not-allowed"
                          }`}
                        >
                          {isOwn ? "Your Listing" : tool.status === "available" ? "Request" : "Unavailable"}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {tab === "requests" && (
          <div className="space-y-4">
            {requests.map((req) => {
              const canApprove = role === "admin" || req.ownerId === currentUser.id;
              return (
                <div
                  key={req.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E3E0D6] bg-white p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[#6A6E67]">{req.id}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                          req.status === "overdue"
                            ? "bg-[#FEE2E2] text-[#B91C1C]"
                            : req.status === "pending"
                              ? "bg-[#FEF3C7] text-[#B45309]"
                              : req.status === "approved"
                                ? "bg-[#E8F4ED] text-[#1B5E3F]"
                                : "bg-[#F3F4F6] text-[#4B5563]"
                        }`}
                      >
                        {req.status}
                      </span>
                      {req.overdueReminderSentAt && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                          <AlertTriangle className="h-3 w-3" /> Reminder sent:{" "}
                          {req.overdueReminderSentAt}
                        </span>
                      )}
                    </div>

                    <h3 className="mt-1.5 text-base font-bold text-[#161816]">{req.toolTitle}</h3>
                    <p className="mt-1 text-xs text-[#575B54]">
                      Borrower: <strong>{req.borrowerName}</strong> → Owner:{" "}
                      <strong>{req.ownerName}</strong> · Dates: {req.startDate} to{" "}
                      <strong>{req.dueDate}</strong>
                    </p>
                    <p className="mt-1 text-xs italic text-[#6A6E67]">&ldquo;{req.note}&rdquo;</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {req.status === "pending" && canApprove && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDecision(req, "approved")}
                          className="rounded-lg bg-[#1B5E3F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#144730] cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision(req, "declined")}
                          className="rounded-lg border border-[#DDD9CE] bg-white px-3.5 py-2 text-xs font-semibold text-[#575B54] hover:border-[#B91C1C] hover:text-[#B91C1C] cursor-pointer"
                        >
                          Decline
                        </button>
                      </>
                    )}

                    {(req.status === "approved" || req.status === "overdue") && canApprove && (
                      <button
                        type="button"
                        onClick={() => handleDecision(req, "returned")}
                        className="rounded-lg bg-[#161816] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1B5E3F] cursor-pointer"
                      >
                        Mark Returned
                      </button>
                    )}

                    {!canApprove && req.status === "pending" && (
                      <span className="text-xs text-[#7A7E77]">Awaiting owner approval</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "admin" && role === "admin" && (
          <div className="space-y-6">
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#D4E6DA] bg-[#EFF7F2] p-5 sm:flex-row sm:items-center">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1B5E3F]">
                  <KeyRound className="h-3.5 w-3.5" /> HMAC-SHA256 + Idempotency Console
                </p>
                <p className="mt-1 text-xs text-[#2D4F3E]">
                  Simulate Workflow 02 (`02-daily-overdue-reminders`) writing back to{" "}
                  <code>/api/webhooks/n8n</code>. Clicking twice tests duplicate-key deduplication.
                </p>
              </div>
              <button
                type="button"
                onClick={simulateIdempotentOverdueRun}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#1B5E3F] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#144730] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Test Idempotent n8n Callback</span>
              </button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[#E3E0D6] bg-white">
              <div className="border-b border-[#EFECE3] px-5 py-3.5">
                <h2 className="text-sm font-bold text-[#161816]">
                  Verified Webhook Deliveries (`webhookDeliveries`)
                </h2>
              </div>
              <div className="divide-y divide-[#EFECE3]">
                {webhookLogs.map((log, i) => (
                  <div
                    key={`${log.idempotencyKey}-${i}`}
                    className="flex flex-col justify-between gap-2 px-5 py-3.5 text-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-mono font-semibold text-[#161816]">
                        {log.idempotencyKey}
                      </p>
                      <p className="text-[#6A6E67]">
                        Workflow: {log.workflowName} · Request: {log.requestId}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#E8F4ED] px-2 py-0.5 font-semibold text-[#1B5E3F]">
                        <Sparkles className="h-3 w-3" /> HMAC Valid
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          log.status === "processed"
                            ? "bg-[#161816] text-white"
                            : "bg-[#FEF3C7] text-[#92400E]"
                        }`}
                      >
                        {log.status}
                      </span>
                      <span className="text-[#7A7E77]">{log.processedAt}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "admin" && role !== "admin" && (
          <div className="rounded-2xl border border-[#F5D0B5] bg-[#FFF8F2] p-8 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-[#C2410C]" />
            <h2 className="mt-3 text-lg font-bold text-[#161816]">Admin Role Required</h2>
            <p className="mt-1 text-xs text-[#575B54]">
              Only users with role=&quot;admin&quot; can inspect webhook audit logs or pause
              community listings.
            </p>
          </div>
        )}
      </main>

      {/* Request to Borrow Modal */}
      {borrowTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
          onClick={() => setBorrowTarget(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleBorrowSubmit}
            className="w-full max-w-md rounded-2xl border border-[#E3E0D6] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3F]">
                  Request to Borrow
                </p>
                <h3 className="mt-0.5 text-lg font-bold text-[#161816]">{borrowTarget.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setBorrowTarget(null)}
                className="rounded-full p-1 text-[#60645E] hover:bg-[#F2F0E8] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#575B54]">
                    <Calendar className="h-3.5 w-3.5 text-[#1B5E3F]" /> Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs text-[#161816] focus:border-[#1B5E3F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#575B54]">
                    <Calendar className="h-3.5 w-3.5 text-[#1B5E3F]" /> Due Date
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs text-[#161816] focus:border-[#1B5E3F] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#575B54]">
                  Pickup Note for {borrowTarget.ownerName}
                </label>
                <textarea
                  rows={3}
                  value={borrowNote}
                  onChange={(e) => setBorrowNote(e.target.value)}
                  placeholder="Share when you'd like to pick up in their neighborhood zone..."
                  className="w-full rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs text-[#161816] focus:border-[#1B5E3F] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="mt-5 w-full rounded-xl bg-[#1B5E3F] px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-[#144730] cursor-pointer"
            >
              Submit Request &amp; Dispatch n8n Webhook
            </button>
          </form>
        </div>
      )}

      {/* List a Tool Modal */}
      {listModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm"
          onClick={() => setListModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateTool}
            className="w-full max-w-md rounded-2xl border border-[#E3E0D6] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B5E3F]">
                  Share With Neighbors
                </p>
                <h3 className="mt-0.5 text-lg font-bold text-[#161816]">List a Community Tool</h3>
              </div>
              <button
                type="button"
                onClick={() => setListModalOpen(false)}
                className="rounded-full p-1 text-[#60645E] hover:bg-[#F2F0E8] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#575B54]">
                  Tool Name *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Bosch Laser Distance Measure"
                  className="w-full rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs text-[#161816] focus:border-[#1B5E3F] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#575B54]">
                    Category
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as ToolCategory)}
                    className="w-full rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs text-[#161816]"
                  >
                    {CATEGORIES.filter((c) => c !== "All").map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#575B54]">
                    Condition
                  </label>
                  <select
                    value={newCondition}
                    onChange={(e) => setNewCondition(e.target.value as ToolCondition)}
                    className="w-full rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs text-[#161816]"
                  >
                    <option value="Like New">Like New</option>
                    <option value="Good">Good</option>
                    <option value="Well Used">Well Used</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#575B54]">
                  Pickup Neighborhood Zone (no street address!)
                </label>
                <input
                  type="text"
                  required
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value)}
                  className="w-full rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs text-[#161816]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#575B54]">
                  Care / Pickup Note
                </label>
                <input
                  type="text"
                  value={newDeposit}
                  onChange={(e) => setNewDeposit(e.target.value)}
                  className="w-full rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs text-[#161816]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="mt-5 w-full rounded-xl bg-[#1B5E3F] px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-[#144730] cursor-pointer"
            >
              Publish Tool Listing
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
