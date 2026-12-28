"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";
import { isClerkConfigured, isConvexConfigured } from "@/lib/demo-data";
import type { ReactNode } from "react";

// Providers are only mounted when the corresponding service is configured.
// Without keys the app still renders (demo mode), which keeps first-run
// screenshots possible before any accounts exist.
const convex = isConvexConfigured
  ? new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!)
  : null;

export default function Providers({ children }: { children: ReactNode }) {
  if (isClerkConfigured && convex) {
    return (
      <ClerkProvider>
        <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
          {children}
        </ConvexProviderWithClerk>
      </ClerkProvider>
    );
  }
  if (isClerkConfigured) {
    return <ClerkProvider>{children}</ClerkProvider>;
  }
  return <>{children}</>;
}
