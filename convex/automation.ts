import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";

// --- HMAC helpers (WebCrypto, available in Convex actions) -----------------
async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message),
  );
  return [...new Uint8Array(sig)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyHmac(
  secret: string,
  message: string,
  signatureHex: string,
): Promise<boolean> {
  const expected = await hmacHex(secret, message);
  if (expected.length !== signatureHex.length) return false;
  // Constant-time comparison to avoid timing leaks.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ signatureHex.charCodeAt(i);
  }
  return diff === 0;
}

// Minimal payload for n8n: ids, event, tool name, dates, recipient contact.
// No descriptions, no unrelated personal data (data minimization).
export const getNotificationPayload = internalQuery({
  args: { requestId: v.id("requests"), recipientRole: v.string() },
  handler: async (ctx, args) => {
    const request = await ctx.db.get(args.requestId);
    if (!request) return null;
    const tool = await ctx.db.get(request.toolId);
    const recipient = await ctx.db.get(
      args.recipientRole === "lender" ? request.lenderId : request.borrowerId,
    );
    return {
      requestId: request._id,
      toolName: tool?.name ?? "a tool",
      status: request.status,
      startDate: request.startDate,
      endDate: request.endDate,
      recipientName: recipient?.name ?? "Neighbor",
      recipientEmail: recipient?.email ?? null,
    };
  },
});

export const logEvent = internalMutation({
  args: {
    requestId: v.id("requests"),
    type: v.string(),
    message: v.string(),
    externalId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.externalId) {
      const dupe = await ctx.db
        .query("automationEvents")
        .withIndex("by_external_id", (q) => q.eq("externalId", args.externalId))
        .unique();
      if (dupe) return { duplicate: true };
    }
    await ctx.db.insert("automationEvents", {
      requestId: args.requestId,
      type: args.type,
      message: args.message,
      externalId: args.externalId,
      createdAt: Date.now(),
    });
    return { duplicate: false };
  },
});

// Convex -> n8n: signed webhook on request create / status change.
// Retries with backoff; outcome is logged on the loan either way so
// failures are visible instead of silent.
export const notifyN8n = internalAction({
  args: {
    event: v.string(),
    requestId: v.id("requests"),
    recipientRole: v.string(),
  },
  handler: async (ctx, args) => {
    const url = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.automation.logEvent, {
        requestId: args.requestId,
        type: "notification_skipped",
        message: "n8n webhook not configured (N8N_WEBHOOK_URL/SECRET).",
      });
      return;
    }
    const payload = await ctx.runQuery(
      internal.automation.getNotificationPayload,
      { requestId: args.requestId, recipientRole: args.recipientRole },
    );
    if (!payload) return;

    const body = JSON.stringify({
      event: args.event,
      recipientRole: args.recipientRole,
      ...payload,
      sentAt: new Date().toISOString(),
    });
    const signature = await hmacHex(secret, body);

    let lastError = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LendLoop-Signature": signature,
          },
          body,
        });
        if (res.ok) {
          await ctx.runMutation(internal.automation.logEvent, {
            requestId: args.requestId,
            type: "notification_sent",
            message: `n8n notified (${args.event}) on attempt ${attempt}.`,
          });
          return;
        }
        lastError = `HTTP ${res.status}`;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
      // Small backoff between retries.
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
    await ctx.runMutation(internal.automation.logEvent, {
      requestId: args.requestId,
      type: "notification_failed",
      message: `n8n webhook failed after 3 attempts: ${lastError}`,
    });
  },
});

// Overdue loans for the daily n8n reminder workflow (called via HTTP).
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = new Date().toISOString().slice(0, 10);
    const approved = await ctx.db
      .query("requests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();
    const overdue = approved.filter((r) => r.endDate < today);
    return await Promise.all(
      overdue.map(async (r) => {
        const tool = await ctx.db.get(r.toolId);
        const borrower = await ctx.db.get(r.borrowerId);
        return {
          requestId: r._id,
          toolName: tool?.name ?? "a tool",
          dueDate: r.endDate,
          borrowerName: borrower?.name ?? "Neighbor",
          borrowerEmail: borrower?.email ?? null,
          reminderCount: r.reminderCount,
        };
      }),
    );
  },
});

// n8n -> Convex write-back after a reminder is sent. Idempotent via
// externalId (n8n sends e.g. "reminder-<requestId>-<yyyy-mm-dd>"), so a
// retried workflow run cannot double-count reminders.
export const recordReminder = internalMutation({
  args: {
    requestId: v.id("requests"),
    externalId: v.string(),
    channel: v.string(),
  },
  handler: async (ctx, args) => {
    const dupe = await ctx.db
      .query("automationEvents")
      .withIndex("by_external_id", (q) => q.eq("externalId", args.externalId))
      .unique();
    if (dupe) return { duplicate: true };

    const request = await ctx.db.get(args.requestId);
    if (!request) throw new Error("Request not found.");
    await ctx.db.patch(args.requestId, {
      reminderCount: request.reminderCount + 1,
      lastReminderAt: Date.now(),
    });
    await ctx.db.insert("automationEvents", {
      requestId: args.requestId,
      type: "reminder_sent",
      message: `Overdue reminder sent via ${args.channel}.`,
      externalId: args.externalId,
      createdAt: Date.now(),
    });
    return { duplicate: false };
  },
});
