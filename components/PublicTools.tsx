"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { DEMO_TOOLS, isConvexConfigured } from "@/lib/demo-data";

type PublicTool = { _id: string; name: string; category: string; status: string };

function ToolGrid({ tools }: { tools: readonly PublicTool[] }) {
  if (tools.length === 0) {
    return <p className="muted">No tools listed yet. Be the first to lend something!</p>;
  }
  return (
    <div className="grid">
      {tools.map((t) => (
        <article className="card" key={t._id}>
          <h3>{t.name}</h3>
          <p className="muted">{t.category}</p>
          <span className={t.status === "available" ? "badge" : "badge loan"}>
            {t.status === "available" ? "Available" : "On loan"}
          </span>
        </article>
      ))}
    </div>
  );
}

// Live version: name + category only, straight from Convex listPublic.
function LiveTools() {
  const tools = useQuery(api.tools.listPublic);
  if (tools === undefined) return <p className="muted">Loading tools…</p>;
  return <ToolGrid tools={tools} />;
}

export default function PublicTools() {
  if (!isConvexConfigured) {
    return (
      <>
        <div className="notice">
          Demo data — connect Convex (see README) to show real listings.
        </div>
        <ToolGrid tools={DEMO_TOOLS} />
      </>
    );
  }
  return <LiveTools />;
}
