import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireUser } from "./lib/auth";

// Public, signed-out view. Data minimization: ONLY name + category (+ status
// so the page can say "available"). No owner name, email, or description
// leaves the server for anonymous visitors.
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(50);
    return tools.map((t) => ({
      _id: t._id,
      name: t.name,
      category: t.category,
      status: t.status,
    }));
  },
});

// Authenticated browse view, optionally filtered by category.
export const listAll = query({
  args: { category: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").order("desc").collect();

    // Attach just enough owner info for the UI (display name + trusted badge).
    return await Promise.all(
      tools.map(async (t) => {
        const owner = await ctx.db.get(t.ownerId);
        return {
          ...t,
          ownerName: owner?.name ?? "Neighbor",
          ownerTrusted: owner?.trustedLender ?? false,
          isMine: t.ownerId === me._id,
        };
      }),
    );
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    return await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .collect();
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const name = args.name.trim();
    if (!name) throw new Error("Tool name is required.");
    return await ctx.db.insert("tools", {
      ownerId: me._id,
      name,
      category: args.category.trim() || "Other",
      condition: args.condition,
      description: args.description.trim().slice(0, 500),
      status: "available",
      createdAt: Date.now(),
    });
  },
});

// Users may edit only their own listings; admins may edit any.
export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new Error("Tool not found.");
    if (tool.ownerId !== me._id && me.role !== "admin") {
      throw new Error("You can only edit your own listings.");
    }
    await ctx.db.patch(args.toolId, {
      name: args.name.trim(),
      category: args.category.trim() || "Other",
      condition: args.condition,
      description: args.description.trim().slice(0, 500),
    });
  },
});

// Users may remove only their own listings; admins may remove any.
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) return; // already gone: idempotent
    if (tool.ownerId !== me._id && me.role !== "admin") {
      throw new Error("You can only remove your own listings.");
    }
    await ctx.db.delete(args.toolId);
  },
});
