import crypto from "crypto";

const MAX_SKEW_SECONDS = 300; // 5-minute replay protection window

/**
 * Computes canonical HMAC-SHA256 signature header (`sha256=<hex>`) over
 * `<unix_timestamp>.<raw_body>` so both timestamp and payload are integrity-protected.
 */
export function signLendLoopPayload(
  secret: string,
  timestamp: string,
  rawBody: string,
): string {
  const digest = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  return `sha256=${digest}`;
}

/**
 * Constant-time verification of X-LendLoop-Signature + X-LendLoop-Timestamp replay check.
 */
export function verifyLendLoopSignature(params: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  rawBody: string;
  nowSec?: number;
}): { ok: true } | { ok: false; reason: string } {
  const { secret, timestamp, signature, rawBody, nowSec = Math.floor(Date.now() / 1000) } = params;

  if (!secret || secret.length < 16) {
    return { ok: false, reason: "Webhook secret is missing or misconfigured" };
  }
  if (!timestamp || !signature) {
    return { ok: false, reason: "Missing X-LendLoop-Timestamp or X-LendLoop-Signature header" };
  }

  const parsedTs = Number(timestamp);
  if (!Number.isFinite(parsedTs) || Math.abs(nowSec - parsedTs) > MAX_SKEW_SECONDS) {
    return { ok: false, reason: "Timestamp outside 5-minute replay protection window" };
  }

  const expected = signLendLoopPayload(secret, timestamp, rawBody);
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(signature, "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return { ok: false, reason: "Signature mismatch" };
  }

  if (!crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
    return { ok: false, reason: "Signature verification failed" };
  }

  return { ok: true };
}

export function buildIdempotencyKey(workflowName: string, requestId: string, dayBucket?: string): string {
  return dayBucket
    ? `${workflowName}:${requestId}:${dayBucket}`
    : `${workflowName}:${requestId}`;
}
