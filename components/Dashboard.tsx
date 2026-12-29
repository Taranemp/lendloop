"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CONDITIONS, isConvexConfigured } from "@/lib/demo-data";

// Authenticated dashboard: browse/filter tools, list a tool, request to
// borrow, and manage my listings / my requests / incoming requests.
// All permission checks are re-done in Convex; this UI just hides actions
// that would fail anyway.
function LiveDashboard() {
  const ensureUser = useMutation(api.users.ensureCurrentUser);
  const me = useQuery(api.users.me);
  const [category, setCategory] = useState("");
  const tools = useQuery(api.tools.listAll, me ? (category ? { category } : {}) : "skip");
  const myListings = useQuery(api.tools.myListings, me ? {} : "skip");
  const myRequests = useQuery(api.requests.myRequests, me ? {} : "skip");
  const incoming = useQuery(api.requests.incomingRequests, me ? {} : "skip");

  const createTool = useMutation(api.tools.create);
  const removeTool = useMutation(api.tools.remove);
  const createRequest = useMutation(api.requests.create);
  const decide = useMutation(api.requests.decide);
  const markReturned = useMutation(api.requests.markReturned);

  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: "", category: CATEGORIES[0], condition: CONDITIONS[1], description: "",
  });
  const [dates, setDates] = useState<Record<string, { start: string; end: string }>>({});

  // Create the local user row on first visit.
  useEffect(() => { ensureUser().catch(() => {}); }, [ensureUser]);

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try { await fn(); } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  return (
    <>
      <h1>Dashboard{me?.name ? ` — hi, ${me.name}` : ""}</h1>
      {me?.role === "admin" && <p><span className="badge trusted">Admin</span></p>}
      {error && <p className="error">{error}</p>}

      <section className="block">
        <h2>List a tool</h2>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await createTool(form);
              setForm({ ...form, name: "", description: "" });
            });
          }}
        >
          <label>Name
            <input required value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Cordless drill" />
          </label>
          <label>Category
            <select value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>Condition
            <select value={form.condition}
              onChange={(e) => setForm({ ...form, condition: e.target.value })}>
              {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>Short description
            <textarea value={form.description} maxLength={500}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Anything a borrower should know" />
          </label>
          <button className="btn" type="submit">List tool</button>
        </form>
      </section>

      <section className="block">
        <h2>All tools</h2>
        <label style={{ maxWidth: 260 }}>Filter by category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <div className="grid" style={{ marginTop: 16 }}>
          {(tools ?? []).map((t: any) => (
            <article className="card" key={t._id}>
              <h3>{t.name}</h3>
              <p className="muted">{t.category} · {t.condition}</p>
              <p>{t.description}</p>
              <p className="muted">
                Lent by {t.ownerName}
                {t.ownerTrusted && <> <span className="badge trusted">Trusted Lender</span></>}
              </p>
              <span className={t.status === "available" ? "badge" : "badge loan"}>
                {t.status === "available" ? "Available" : "On loan"}
              </span>
              {!t.isMine && t.status === "available" && (
                <form
                  className="stack"
                  style={{ marginTop: 12 }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const d = dates[t._id];
                    if (d?.start && d?.end) {
                      run(() => createRequest({
                        toolId: t._id, startDate: d.start, endDate: d.end,
                      }));
                    }
                  }}
                >
                  <label>From
                    <input type="date" required
                      onChange={(e) => setDates({
                        ...dates, [t._id]: { ...dates[t._id], start: e.target.value },
                      })} />
                  </label>
                  <label>Until
                    <input type="date" required
                      onChange={(e) => setDates({
                        ...dates, [t._id]: { ...dates[t._id], end: e.target.value },
                      })} />
                  </label>
                  <button className="btn" type="submit">Request to borrow</button>
                </form>
              )}
            </article>
          ))}
        </div>
        {tools !== undefined && tools.length === 0 && (
          <p className="muted">No tools in this category yet.</p>
        )}
      </section>

      <section className="block">
        <h2>My listings</h2>
        <ul className="plain">
          {(myListings ?? []).map((t: any) => (
            <li className="card row" key={t._id} style={{ justifyContent: "space-between" }}>
              <span><strong>{t.name}</strong> <span className="muted">({t.category})</span></span>
              <button className="btn danger"
                onClick={() => run(() => removeTool({ toolId: t._id }))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        {myListings?.length === 0 && <p className="muted">You have not listed any tools yet.</p>}
      </section>

      <section className="block">
        <h2>Incoming requests</h2>
        <ul className="plain">
          {(incoming ?? []).map((r: any) => (
            <li className="card" key={r._id}>
              <strong>{r.toolName}</strong> — {r.borrowerName} wants it{" "}
              {r.startDate} → {r.endDate}{" "}
              <span className="badge">{r.status}</span>
              {r.overdue && <> <span className="badge overdue">Overdue</span></>}
              <div className="row" style={{ marginTop: 10 }}>
                {r.status === "pending" && (
                  <>
                    <button className="btn"
                      onClick={() => run(() => decide({ requestId: r._id, decision: "approved" }))}>
                      Approve
                    </button>
                    <button className="btn secondary"
                      onClick={() => run(() => decide({ requestId: r._id, decision: "declined" }))}>
                      Decline
                    </button>
                  </>
                )}
                {r.status === "approved" && (
                  <button className="btn"
                    onClick={() => run(() => markReturned({ requestId: r._id }))}>
                    Mark returned
                  </button>
                )}
              </div>
              <AutomationLog events={r.automation} />
            </li>
          ))}
        </ul>
        {incoming?.length === 0 && <p className="muted">No one has requested your tools yet.</p>}
      </section>

      <section className="block">
        <h2>My requests</h2>
        <ul className="plain">
          {(myRequests ?? []).map((r: any) => (
            <li className="card" key={r._id}>
              <strong>{r.toolName}</strong> from {r.lenderName}
              {r.lenderTrusted && <> <span className="badge trusted">Trusted Lender</span></>}{" "}
              {r.startDate} → {r.endDate} <span className="badge">{r.status}</span>
              {r.overdue && <> <span className="badge overdue">Overdue</span></>}
              <AutomationLog events={r.automation} />
            </li>
          ))}
        </ul>
        {myRequests?.length === 0 && <p className="muted">You have not requested any tools yet.</p>}
      </section>
    </>
  );
}

// Bonus: recent automation activity (notifications/reminders) per loan.
function AutomationLog({ events }: { events?: any[] }) {
  if (!events?.length) return null;
  return (
    <div className="automation">
      {events.map((e, i) => (
        <div key={i}>
          🤖 {new Date(e.createdAt).toLocaleString()} — {e.message}
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  if (!isConvexConfigured) {
    return (
      <>
        <h1>Dashboard</h1>
        <div className="notice">
          Demo mode — connect Clerk + Convex (see README) to list tools,
          request loans, and manage requests for real. The public page
          already shows how listings look.
        </div>
      </>
    );
  }
  return <LiveDashboard />;
}
