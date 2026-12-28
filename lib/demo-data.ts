// Seed data shown ONLY when Convex is not configured yet, so the public
// page can be demoed/screenshotted before accounts are created.
// It is clearly labeled "Demo data" in the UI and never mixed with real data.
export const DEMO_TOOLS = [
  { _id: "demo-1", name: "Cordless drill", category: "Power tools", status: "available" },
  { _id: "demo-2", name: "Extension ladder (3m)", category: "Home & garden", status: "available" },
  { _id: "demo-3", name: "Projector", category: "Electronics", status: "on_loan" },
  { _id: "demo-4", name: "Camping tent (4-person)", category: "Outdoors", status: "available" },
  { _id: "demo-5", name: "Pressure washer", category: "Home & garden", status: "available" },
  { _id: "demo-6", name: "Tile cutter", category: "Power tools", status: "available" },
] as const;

export const CATEGORIES = [
  "Power tools",
  "Home & garden",
  "Kitchen",
  "Electronics",
  "Outdoors",
  "Other",
];

export const CONDITIONS = ["Like new", "Good", "Well used"];

export const isConvexConfigured = Boolean(
  process.env.NEXT_PUBLIC_CONVEX_URL &&
    !process.env.NEXT_PUBLIC_CONVEX_URL.includes("your-deployment"),
);
export const isClerkConfigured = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.includes("replace_me"),
);
