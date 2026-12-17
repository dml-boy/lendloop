"use client";

import { ClerkProvider } from "@clerk/nextjs";
import { ConvexReactClient, ConvexProvider } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useAuth } from "@clerk/nextjs";
import { useMemo, type ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

  const hasClerk = Boolean(clerkKey) && !clerkKey?.includes("replace_me");
  const hasConvex = Boolean(convexUrl) && !convexUrl?.includes("your-deployment");

  const convexClient = useMemo(() => {
    if (!hasConvex || !convexUrl) return null;
    return new ConvexReactClient(convexUrl);
  }, [hasConvex, convexUrl]);

  if (hasClerk && convexClient) {
    return (
      <ClerkProvider publishableKey={clerkKey}>
        <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
          {children}
        </ConvexProviderWithClerk>
      </ClerkProvider>
    );
  }

  if (hasClerk) {
    return <ClerkProvider publishableKey={clerkKey}>{children}</ClerkProvider>;
  }

  if (convexClient) {
    return <ConvexProvider client={convexClient}>{children}</ConvexProvider>;
  }

  return <>{children}</>;
}
