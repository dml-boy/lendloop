import { NextResponse } from "next/server";
import { INITIAL_REQUESTS } from "@/lib/demoStore";
import { verifyLendLoopSignature } from "@/lib/hmac";

export async function GET(request: Request) {
  const secret = process.env.LENDLOOP_WEBHOOK_SECRET ?? "";
  const verification = verifyLendLoopSignature({
    secret,
    timestamp: request.headers.get("x-lendloop-timestamp"),
    signature: request.headers.get("x-lendloop-signature"),
    rawBody: "",
  });

  if (!verification.ok) {
    return NextResponse.json({ error: verification.reason }, { status: 401 });
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const items = INITIAL_REQUESTS.filter(
    (req) =>
      (req.status === "approved" || req.status === "overdue") &&
      req.dueDate < todayIso &&
      !req.overdueReminderSentAt,
  );

  return NextResponse.json({ todayIso, items }, { status: 200 });
}
