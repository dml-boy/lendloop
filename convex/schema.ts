import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * LendLoop data model following strict data minimization:
 * - Neighborhood zone only (never raw home street addresses or GPS coords)
 * - Explicit RBAC roles ("admin" | "user")
 * - Idempotent webhook delivery log keyed by unique idempotencyKey
 */
export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    displayName: v.string(),
    role: v.union(v.literal("admin"), v.literal("user")),
    neighborhoodZone: v.string(),
    createdAt: v.number(),
  }).index("by_clerk_id", ["clerkId"]),

  tools: defineTable({
    ownerId: v.id("users"),
    ownerClerkId: v.string(),
    title: v.string(),
    category: v.union(
      v.literal("Power Tools"),
      v.literal("Gardening"),
      v.literal("Kitchen"),
      v.literal("Camping"),
      v.literal("Auto & Bike"),
    ),
    condition: v.union(v.literal("Like New"), v.literal("Good"), v.literal("Well Used")),
    depositNote: v.string(),
    status: v.union(v.literal("available"), v.literal("borrowed"), v.literal("paused")),
    pickupZone: v.string(),
    createdAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_owner", ["ownerId"]),

  borrowRequests: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    ownerId: v.id("users"),
    startDate: v.string(),
    dueDate: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("declined"),
      v.literal("returned"),
      v.literal("overdue"),
    ),
    note: v.string(),
    overdueReminderSentAt: v.optional(v.number()),
    notificationDeliveredAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status", ["status"]),

  webhookDeliveries: defineTable({
    idempotencyKey: v.string(),
    workflowName: v.string(),
    requestId: v.string(),
    status: v.union(v.literal("processed"), v.literal("duplicate_ignored")),
    processedAt: v.number(),
  }).index("by_idempotency_key", ["idempotencyKey"]),

  auditLogs: defineTable({
    actorId: v.string(),
    action: v.string(),
    targetId: v.string(),
    createdAt: v.number(),
  }).index("by_created_at", ["createdAt"]),
});
