import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyLendLoopSignature } from "@/lib/hmac";

const CallbackSchema = z.object({
  workflowName: z.enum(["01-borrow-request-notification", "02-daily-overdue-reminders"]),
  requestId: z.string().min(1).max(128),
  eventType: z.enum(["notification_sent", "overdue_reminded"]),
});

// In-memory idempotency store for local dev / edge gateway parity with Convex webhookDeliveries table
const processedKeys = new Map<string, number>();

export async function POST(request: Request) {
  const rawBody = await request.text();
  const secret = process.env.LENDLOOP_WEBHOOK_SECRET ?? "";
  const timestamp = request.headers.get("x-lendloop-timestamp");
  const signature = request.headers.get("x-lendloop-signature");
  const idempotencyKey = request.headers.get("x-idempotency-key");

  const verification = verifyLendLoopSignature({
    secret,
    timestamp,
    signature,
    rawBody,
  });

  if (!verification.ok) {
    return NextResponse.json({ error: verification.reason }, { status: 401 });
  }

  if (!idempotencyKey || idempotencyKey.trim().length < 4) {
    return NextResponse.json(
      { error: "Missing or invalid X-Idempotency-Key header" },
      { status: 400 },
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = CallbackSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Payload validation failed", issues: parsed.error.flatten() },
      { status: 422 },
    );
  }

  if (processedKeys.has(idempotencyKey)) {
    return NextResponse.json(
      {
        ok: true,
        deduplicated: true,
        idempotencyKey,
        processedAt: processedKeys.get(idempotencyKey),
      },
      { status: 200 },
    );
  }

  const now = Date.now();
  processedKeys.set(idempotencyKey, now);

  return NextResponse.json(
    {
      ok: true,
      deduplicated: false,
      idempotencyKey,
      workflowName: parsed.data.workflowName,
      requestId: parsed.data.requestId,
      eventType: parsed.data.eventType,
      processedAt: now,
    },
    { status: 200 },
  );
}
