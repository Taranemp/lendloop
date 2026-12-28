import type { MutationCtx, QueryCtx } from "../_generated/server";

// --- Authorization helpers -------------------------------------------------
// Every Convex function that touches private data goes through these.
// RBAC is enforced here, server-side; hiding a button in the UI is only UX.

export async function requireIdentity(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("You must be signed in.");
  return identity;
}

export async function requireUser(ctx: QueryCtx | MutationCtx) {
  const identity = await requireIdentity(ctx);
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q: any) => q.eq("clerkId", identity.subject))
    .unique();
  if (!user) {
    throw new Error("Profile not initialized. Call users.ensureCurrentUser first.");
  }
  return user;
}

export async function requireAdmin(ctx: QueryCtx | MutationCtx) {
  const user = await requireUser(ctx);
  if (user.role !== "admin") throw new Error("Admins only.");
  return user;
}
