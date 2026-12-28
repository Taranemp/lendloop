import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin, requireIdentity, requireUser } from "./lib/auth";

// Called once after sign-in (from the dashboard) to create/refresh the
// local user row. Role comes from the ADMIN_EMAILS env var (comma-separated)
// so the first admin can be bootstrapped without touching the database.
export const ensureCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    const adminEmails = (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const isAdmin =
      !!identity.email && adminEmails.includes(identity.email.toLowerCase());

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        email: identity.email,
        name: identity.name,
        // Never silently demote an admin if env vars change.
        role: isAdmin ? "admin" : existing.role,
      });
      return existing._id;
    }
    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      email: identity.email,
      name: identity.name,
      role: isAdmin ? "admin" : "user",
      trustedLender: false,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();
  },
});

// Admin: mark/unmark a lender as trusted (shown as a badge in the UI).
export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    await ctx.db.patch(args.userId, { trustedLender: args.trusted });
  },
});

// Admin: list users (for the trusted-lender control).
export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      _id: u._id,
      name: u.name ?? "Neighbor",
      email: u.email,
      role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

// Small helper used by other modules to check the caller without throwing
// in queries that render for signed-out visitors.
export const currentRole = query({
  args: {},
  handler: async (ctx) => {
    try {
      const user = await requireUser(ctx);
      return user.role;
    } catch {
      return null;
    }
  },
});
