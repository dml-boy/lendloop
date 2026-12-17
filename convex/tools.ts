import { mutationGeneric, queryGeneric } from "convex/server";
import { v } from "convex/values";
import { assertOwnerOrAdmin, requireAdmin, requireUser } from "./authHelpers";

export const listTools = queryGeneric({
  args: {
    includePaused: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (args.includePaused) {
      await requireAdmin(ctx);
      return await ctx.db.query("tools").order("desc").collect();
    }
    const all = await ctx.db.query("tools").order("desc").collect();
    return all.filter((tool) => tool.status !== "paused");
  },
});

export const createTool = mutationGeneric({
  args: {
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
    pickupZone: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const now = Date.now();
    const toolId = await ctx.db.insert("tools", {
      ownerId: user._id,
      ownerClerkId: user.clerkId,
      title: args.title.trim(),
      category: args.category,
      condition: args.condition,
      depositNote: args.depositNote.trim(),
      status: "available",
      pickupZone: args.pickupZone.trim(),
      createdAt: now,
    });

    await ctx.db.insert("auditLogs", {
      actorId: user.clerkId,
      action: "tool.created",
      targetId: String(toolId),
      createdAt: now,
    });

    return toolId;
  },
});

export const updateToolStatus = mutationGeneric({
  args: {
    toolId: v.id("tools"),
    status: v.union(v.literal("available"), v.literal("borrowed"), v.literal("paused")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }

    assertOwnerOrAdmin(user, tool.ownerId);
    await ctx.db.patch(args.toolId, { status: args.status });

    await ctx.db.insert("auditLogs", {
      actorId: user.clerkId,
      action: `tool.status.${args.status}`,
      targetId: String(args.toolId),
      createdAt: Date.now(),
    });
  },
});

export const adminArchiveTool = mutationGeneric({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) throw new Error("Tool not found.");

    await ctx.db.patch(args.toolId, { status: "paused" });
    await ctx.db.insert("auditLogs", {
      actorId: admin.clerkId,
      action: "admin.tool.paused",
      targetId: String(args.toolId),
      createdAt: Date.now(),
    });
  },
});
