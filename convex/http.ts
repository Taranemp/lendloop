import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifyHmac } from "./automation";

// HTTP endpoints used by n8n. Both directions are HMAC-signed with
// AUTOMATION_SHARED_SECRET (set in Convex env vars + n8n environment).
// Requests without a valid signature are rejected with 401.
const http = httpRouter();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// GET /overdue-loans
// n8n signs the string "GET /overdue-loans <unix-seconds>" and sends
// X-LendLoop-Timestamp + X-LendLoop-Signature. Timestamps older than
// 5 minutes are rejected (replay protection).
http.route({
  path: "/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.AUTOMATION_SHARED_SECRET;
    if (!secret) return json({ error: "automation not configured" }, 503);
    const ts = req.headers.get("x-lendloop-timestamp") ?? "";
    const sig = req.headers.get("x-lendloop-signature") ?? "";
    const age = Math.abs(Date.now() / 1000 - Number(ts));
    if (!ts || Number.isNaN(age) || age > 300) {
      return json({ error: "stale or missing timestamp" }, 401);
    }
    const ok = await verifyHmac(secret, `GET /overdue-loans ${ts}`, sig);
    if (!ok) return json({ error: "bad signature" }, 401);

    const loans = await ctx.runQuery(internal.automation.overdueLoans, {});
    return json({ loans });
  }),
});

// POST /reminder-status  { requestId, externalId, channel }
// Signature is HMAC over the raw request body.
http.route({
  path: "/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.AUTOMATION_SHARED_SECRET;
    if (!secret) return json({ error: "automation not configured" }, 503);
    const raw = await req.text();
    const sig = req.headers.get("x-lendloop-signature") ?? "";
    const ok = await verifyHmac(secret, raw, sig);
    if (!ok) return json({ error: "bad signature" }, 401);

    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return json({ error: "invalid JSON" }, 400);
    }
    if (!parsed.requestId || !parsed.externalId) {
      return json({ error: "requestId and externalId are required" }, 400);
    }
    const result = await ctx.runMutation(internal.automation.recordReminder, {
      requestId: parsed.requestId,
      externalId: String(parsed.externalId),
      channel: String(parsed.channel ?? "n8n"),
    });
    return json({ ok: true, ...result });
  }),
});

export default http;
