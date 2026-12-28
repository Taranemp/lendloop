import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Data model notes (data minimization):
// - We store only what the lending flow needs: a Clerk user id, an optional
//   display name/email (for notifications), role, and a trusted flag.
// - No addresses, phone numbers, or payment details anywhere.
export default defineSchema({
  users: defineTable({
    clerkId: v.string(), // Clerk "sub" claim; the identity anchor
    email: v.optional(v.string()),
    name: v.optional(v.string()),
    role: v.union(v.literal("user"), v.literal("admin")),
    trustedLender: v.boolean(),
  }).index("by_clerk_id", ["clerkId"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: v.string(),
    condition: v.string(), // e.g. "Like new" | "Good" | "Well used"
    description: v.string(),
    // "available" can be requested; "on_loan" while a loan is approved.
    status: v.union(v.literal("available"), v.literal("on_loan")),
    createdAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"]),

  requests: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    lenderId: v.id("users"), // denormalized owner id for easy auth checks
    startDate: v.string(), // ISO date yyyy-mm-dd
    endDate: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("declined"),
      v.literal("returned"),
    ),
    createdAt: v.number(),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    reminderCount: v.number(),
    lastReminderAt: v.optional(v.number()),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_tool", ["toolId"])
    .index("by_status", ["status"]),

  // Audit trail of automation activity, shown on each loan (bonus feature).
  // externalId makes n8n write-backs idempotent: replaying the same
  // reminder event is a no-op instead of double-counting.
  automationEvents: defineTable({
    requestId: v.id("requests"),
    type: v.string(), // "notification_sent" | "reminder_sent" | ...
    message: v.string(),
    externalId: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_request", ["requestId"])
    .index("by_external_id", ["externalId"]),
});
