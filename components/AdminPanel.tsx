"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { isConvexConfigured } from "@/lib/demo-data";

// Admin view: all loans, remove any listing, mark Trusted Lenders.
// Every query/mutation here re-checks the admin role inside Convex,
// so a non-admin opening this page simply gets an error state.
function LiveAdmin() {
  const me = useQuery(api.users.me);
  const loans = useQuery(api.requests.listAllLoans, me?.role === "admin" ? {} : "skip");
  const users = useQuery(api.users.listUsers, me?.role === "admin" ? {} : "skip");
  const tools = useQuery(api.tools.listAll, me ? {} : "skip");
  const removeTool = useMutation(api.tools.remove);
  const setTrusted = useMutation(api.users.setTrustedLender);

  if (me === undefined) return <p className="muted">Loading…</p>;
  if (!me || me.role !== "admin") {
    return (
      <div className="notice">
        Admins only. To become the first admin, add your email to the
        <code> ADMIN_EMAILS</code> environment variable in Convex and sign in again.
      </div>
    );
  }

  return (
    <>
      <h1>Admin</h1>

      <section className="block">
        <h2>All loans</h2>
        <ul className="plain">
          {(loans ?? []).map((r: any) => (
            <li className="card" key={r._id}>
              <strong>{r.toolName}</strong>: {r.borrowerName} ← {r.lenderName}{" "}
              {r.startDate} → {r.endDate} <span className="badge">{r.status}</span>
              {r.overdue && <> <span className="badge overdue">Overdue</span></>}
              <span className="muted"> · reminders: {r.reminderCount}</span>
            </li>
          ))}
        </ul>
        {loans?.length === 0 && <p className="muted">No loans yet.</p>}
      </section>

      <section className="block">
        <h2>All listings</h2>
        <ul className="plain">
          {(tools ?? []).map((t: any) => (
            <li className="card row" key={t._id} style={{ justifyContent: "space-between" }}>
              <span><strong>{t.name}</strong> <span className="muted">by {t.ownerName}</span></span>
              <button className="btn danger" onClick={() => removeTool({ toolId: t._id })}>
                Remove listing
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="block">
        <h2>Trusted Lenders</h2>
        <ul className="plain">
          {(users ?? []).map((u: any) => (
            <li className="card row" key={u._id} style={{ justifyContent: "space-between" }}>
              <span>
                {u.name} <span className="muted">{u.email}</span>{" "}
                {u.trustedLender && <span className="badge trusted">Trusted Lender</span>}
              </span>
              <button
                className="btn secondary"
                onClick={() => setTrusted({ userId: u._id, trusted: !u.trustedLender })}
              >
                {u.trustedLender ? "Unmark" : "Mark trusted"}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export default function AdminPanel() {
  if (!isConvexConfigured) {
    return (
      <>
        <h1>Admin</h1>
        <div className="notice">
          Demo mode — connect Clerk + Convex and set <code>ADMIN_EMAILS</code>
          (see README) to use the admin panel.
        </div>
      </>
    );
  }
  return <LiveAdmin />;
}
