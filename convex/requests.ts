import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { requireAdmin, requireUser } from "./lib/auth";

// Schedule a signed webhook to n8n. Fire-and-forget from the mutation's
// point of view: the loan state change must succeed even if n8n is down.
// The action retries and logs the outcome as an automation event.
async function notify(
  ctx: any,
  event: string,
  requestId: string,
  recipientRole: "lender" | "borrower",
) {
  await ctx.scheduler.runAfter(0, internal.automation.notifyN8n, {
    event,
    requestId,
    recipientRole,
  });
}

function isValidDateRange(start: string, end: string) {
  // ISO yyyy-mm-dd strings compare correctly lexicographically.
  return /^\d{4}-\d{2}-\d{2}$/.test(start) && start <= end;
}

export const create = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    if (!isValidDateRange(args.startDate, args.endDate)) {
      throw new Error("Please pick a valid date range.");
    }
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new Error("Tool not found.");
    if (tool.ownerId === me._id) throw new Error("You cannot borrow your own tool.");
    if (tool.status !== "available") throw new Error("This tool is currently on loan.");

    // Prevent double-booking against already-approved loans.
    const existing = await ctx.db
      .query("requests")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId))
      .collect();
    const overlaps = existing.some(
      (r) =>
        r.status === "approved" &&
        args.startDate <= r.endDate &&
        r.startDate <= args.endDate,
    );
    if (overlaps) throw new Error("Those dates overlap an existing loan.");

    const requestId = await ctx.db.insert("requests", {
      toolId: args.toolId,
      borrowerId: me._id,
      lenderId: tool.ownerId,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      createdAt: Date.now(),
      reminderCount: 0,
    });
    await notify(ctx, "request_created", requestId, "lender");
    return requestId;
  },
});

async function enrich(ctx: any, requests: any[]) {
  return await Promise.all(
    requests.map(async (r) => {
      const tool = await ctx.db.get(r.toolId);
      const borrower = await ctx.db.get(r.borrowerId);
      const lender = await ctx.db.get(r.lenderId);
      const events = await ctx.db
        .query("automationEvents")
        .withIndex("by_request", (q: any) => q.eq("requestId", r._id))
        .order("desc")
        .take(5);
      return {
        ...r,
        toolName: tool?.name ?? "(removed tool)",
        borrowerName: borrower?.name ?? "Neighbor",
        lenderName: lender?.name ?? "Neighbor",
        lenderTrusted: lender?.trustedLender ?? false,
        overdue:
          r.status === "approved" &&
          r.endDate < new Date().toISOString().slice(0, 10),
        automation: events.map((e: any) => ({
          type: e.type,
          message: e.message,
          createdAt: e.createdAt,
        })),
      };
    }),
  );
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .collect();
    return enrich(ctx, rows);
  },
});

export const incomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query("requests")
      .withIndex("by_lender", (q) => q.eq("lenderId", me._id))
      .order("desc")
      .collect();
    return enrich(ctx, rows);
  },
});

// Only the lender (tool owner) can approve or decline.
export const decide = mutation({
  args: {
    requestId: v.id("requests"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) throw new Error("Request not found.");
    if (request.lenderId !== me._id) {
      throw new Error("Only the tool owner can decide on this request.");
    }
    if (request.status !== "pending") throw new Error("Request already decided.");

    await ctx.db.patch(args.requestId, {
      status: args.decision,
      decidedAt: Date.now(),
    });
    if (args.decision === "approved") {
      await ctx.db.patch(request.toolId, { status: "on_loan" });
    }
    await notify(
      ctx,
      args.decision === "approved" ? "request_approved" : "request_declined",
      args.requestId,
      "borrower",
    );
  },
});

// Lender confirms the tool came back; the tool becomes available again.
export const markReturned = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) throw new Error("Request not found.");
    if (request.lenderId !== me._id && me.role !== "admin") {
      throw new Error("Only the lender (or an admin) can mark a loan returned.");
    }
    if (request.status !== "approved") throw new Error("Loan is not active.");
    await ctx.db.patch(args.requestId, {
      status: "returned",
      returnedAt: Date.now(),
    });
    const tool = await ctx.db.get(request.toolId);
    if (tool) await ctx.db.patch(request.toolId, { status: "available" });
    await notify(ctx, "loan_returned", args.requestId, "borrower");
  },
});

// Admin: every loan in the system.
export const listAllLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("requests").order("desc").collect();
    return enrich(ctx, rows);
  },
});
