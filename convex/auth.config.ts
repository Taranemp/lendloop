// Tells Convex to trust JWTs issued by our Clerk instance.
// Set CLERK_JWT_ISSUER_DOMAIN in the Convex dashboard env vars, e.g.
// https://your-app.clerk.accounts.dev
// In Clerk, create a JWT template named "convex" (Clerk docs: Convex + Clerk).
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};
