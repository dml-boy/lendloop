import { actionGeneric, mutationGeneric, queryGeneric } from "convex/server";
import { v } from "convex/values";
import { assertOwnerOrAdmin, requireAdmin, requireUser } from "./authHelpers";

export const listMyRequests = queryGeneric({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const asBorrower = await ctx.db
      .query("borrowRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    const asOwner = await ctx.db
      .query("borrowRequests")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();

    const merged = new Map<string, (typeof asBorrower)[number]>();
    for (const req of [...asBorrower, ...asOwner]) {
      merged.set(String(req._id), req);
    }
    return Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const listAdminOverview = queryGeneric({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const requests = await ctx.db.query("borrowRequests").order("desc").collect();
    const deliveries = await ctx.db.query("webhookDeliveries").order("desc").take(50);
    const logs = await ctx.db.query("auditLogs").order("desc").take(50);
    return { requests, deliveries, logs };
  },
});

export const createBorrowRequest = mutationGeneric({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    dueDate: v.string(),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const borrower = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.status !== "available") {
      throw new Error("Tool is not currently available for borrowing.");
    }
    if (tool.ownerId === borrower._id) {
      throw new Error("Owners cannot borrow their own listed tool.");
    }

    const now = Date.now();
    const requestId = await ctx.db.insert("borrowRequests", {
      toolId: tool._id,
      borrowerId: borrower._id,
      ownerId: tool.ownerId,
      startDate: args.startDate,
      dueDate: args.dueDate,
      status: "pending",
      note: args.note.trim().slice(0, 400),
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorId: borrower.clerkId,
      action: "borrow_request.created",
      targetId: String(requestId),
      createdAt: now,
    });

    return requestId;
  },
});

export const decideBorrowRequest = mutationGeneric({
  args: {
    requestId: v.id("borrowRequests"),
    decision: v.union(v.literal("approved"), v.literal("declined"), v.literal("returned")),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx);
    const req = await ctx.db.get(args.requestId);
    if (!req) throw new Error("Borrow request not found.");

    assertOwnerOrAdmin(actor, req.ownerId);

    const now = Date.now();
    await ctx.db.patch(args.requestId, {
      status: args.decision,
      updatedAt: now,
    });

    if (args.decision === "approved") {
      await ctx.db.patch(req.toolId, { status: "borrowed" });
    } else if (args.decision === "returned") {
      await ctx.db.patch(req.toolId, { status: "available" });
    }

    await ctx.db.insert("auditLogs", {
      actorId: actor.clerkId,
      action: `borrow_request.${args.decision}`,
      targetId: String(args.requestId),
      createdAt: now,
    });
  },
});

export const listOverdueForWorkflow = queryGeneric({
  args: { todayIso: v.string() },
  handler: async (ctx, args) => {
    const approved = await ctx.db
      .query("borrowRequests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    return approved.filter((req) => req.dueDate < args.todayIso && !req.overdueReminderSentAt);
  },
});

export const recordIdempotentCallback = mutationGeneric({
  args: {
    idempotencyKey: v.string(),
    workflowName: v.string(),
    requestId: v.id("borrowRequests"),
    eventType: v.union(v.literal("notification_sent"), v.literal("overdue_reminded")),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();

    if (existing) {
      return { deduplicated: true, processedAt: existing.processedAt };
    }

    const req = await ctx.db.get(args.requestId);
    if (!req) {
      throw new Error("Target borrowRequest not found.");
    }

    const now = Date.now();
    await ctx.db.insert("webhookDeliveries", {
      idempotencyKey: args.idempotencyKey,
      workflowName: args.workflowName,
      requestId: String(args.requestId),
      status: "processed",
      processedAt: now,
    });

    if (args.eventType === "overdue_reminded") {
      await ctx.db.patch(args.requestId, {
        status: "overdue",
        overdueReminderSentAt: now,
        updatedAt: now,
      });
    } else {
      await ctx.db.patch(args.requestId, {
        notificationDeliveredAt: now,
        updatedAt: now,
      });
    }

    return { deduplicated: false, processedAt: now };
  },
});

/**
 * Signed outbound trigger to n8n Workflow 01 (borrow-request notification).
 */
export const dispatchBorrowNotification = actionGeneric({
  args: {
    requestId: v.string(),
    toolTitle: v.string(),
    pickupZone: v.string(),
    dueDate: v.string(),
  },
  handler: async (_ctx, args) => {
    const webhookUrl = process.env.N8N_BORROW_WEBHOOK_URL;
    const secret = process.env.LENDLOOP_WEBHOOK_SECRET;
    if (!webhookUrl || !secret) {
      return { skipped: true, reason: "N8N webhook environment variables not configured" };
    }

    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({
      event: "borrow_request.created",
      requestId: args.requestId,
      toolTitle: args.toolTitle,
      pickupZone: args.pickupZone,
      dueDate: args.dueDate,
    });

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const sigBuffer = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${timestamp}.${body}`),
    );
    const signature = Array.from(new Uint8Array(sigBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-LendLoop-Timestamp": timestamp,
        "X-LendLoop-Signature": `sha256=${signature}`,
        "X-Idempotency-Key": `borrow-req-${args.requestId}`,
      },
      body,
    });

    return { skipped: false, status: res.status };
  },
});
