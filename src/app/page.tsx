import { LendLoopBoard } from "@/components/LendLoopBoard";

export default function HomePage() {
  const hasLiveBackend =
    Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.includes("replace_me") &&
    Boolean(process.env.NEXT_PUBLIC_CONVEX_URL) &&
    !process.env.NEXT_PUBLIC_CONVEX_URL?.includes("your-deployment");

  return <LendLoopBoard hasLiveBackend={hasLiveBackend} />;
}
