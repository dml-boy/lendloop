import { httpActionGeneric, httpRouter, makeFunctionReference } from "convex/server";

const http = httpRouter();

async function verifyHmac(
  secret: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
  rawBody: string,
): Promise<boolean> {
  if (!secret || !timestampHeader || !signatureHeader) return false;
  const ts = Number(timestampHeader);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expectedBuf = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestampHeader}.${rawBody}`),
  );
  const expectedHex =
    "sha256=" +
    Array.from(new Uint8Array(expectedBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

  if (expectedHex.length !== signatureHeader.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expectedHex.length; i++) {
    mismatch |= expectedHex.charCodeAt(i) ^ signatureHeader.charCodeAt(i);
  }
  return mismatch === 0;
}

const listOverdueRef = makeFunctionReference<"query">("borrowRequests:listOverdueForWorkflow");
const recordCallbackRef = makeFunctionReference<"mutation">(
  "borrowRequests:recordIdempotentCallback",
);

http.route({
  path: "/api/n8n/overdue",
  method: "GET",
  handler: httpActionGeneric(async (ctx, request) => {
    const secret = process.env.LENDLOOP_WEBHOOK_SECRET ?? "";
    const ok = await verifyHmac(
      secret,
      request.headers.get("x-lendloop-timestamp"),
      request.headers.get("x-lendloop-signature"),
      "",
    );
    if (!ok) {
      return new Response(JSON.stringify({ error: "Invalid HMAC signature" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const items = await ctx.runQuery(listOverdueRef, { todayIso });
    return new Response(JSON.stringify({ todayIso, items }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

http.route({
  path: "/api/n8n/callback",
  method: "POST",
  handler: httpActionGeneric(async (ctx, request) => {
    const secret = process.env.LENDLOOP_WEBHOOK_SECRET ?? "";
    const rawBody = await request.text();
    const ok = await verifyHmac(
      secret,
      request.headers.get("x-lendloop-timestamp"),
      request.headers.get("x-lendloop-signature"),
      rawBody,
    );
    if (!ok) {
      return new Response(JSON.stringify({ error: "Invalid HMAC signature" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const idempotencyKey = request.headers.get("x-idempotency-key");
    if (!idempotencyKey) {
      return new Response(JSON.stringify({ error: "Missing X-Idempotency-Key" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const payload = JSON.parse(rawBody) as {
      workflowName: string;
      requestId: string;
      eventType: "notification_sent" | "overdue_reminded";
    };

    const result = await ctx.runMutation(recordCallbackRef, {
      idempotencyKey,
      workflowName: payload.workflowName,
      requestId: payload.requestId,
      eventType: payload.eventType,
    });

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

export default http;
