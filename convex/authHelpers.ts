import type { GenericDataModel, GenericMutationCtx, GenericQueryCtx } from "convex/server";
import type { GenericId } from "convex/values";

export type AppRole = "admin" | "user";

export interface AuthenticatedUser {
  _id: GenericId<"users">;
  clerkId: string;
  displayName: string;
  role: AppRole;
  neighborhoodZone: string;
}

type DbCtx = GenericQueryCtx<GenericDataModel> | GenericMutationCtx<GenericDataModel>;

/**
 * Verifies the Clerk JWT identity present in Convex ctx.auth and resolves
 * the corresponding user record. Throws if unauthenticated or not provisioned.
 */
export async function requireUser(ctx: DbCtx): Promise<AuthenticatedUser> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthorized: Valid Clerk session required.");
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .unique();

  if (!user) {
    throw new Error("Forbidden: User profile is not provisioned in LendLoop.");
  }

  return user as unknown as AuthenticatedUser;
}

/**
 * Enforces strict admin-only RBAC for moderation and automation audit endpoints.
 */
export async function requireAdmin(ctx: DbCtx): Promise<AuthenticatedUser> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") {
    throw new Error("Forbidden: Community admin role required.");
  }
  return user;
}

/**
 * Enforces object-level authorization: only the resource owner or an admin may mutate.
 */
export function assertOwnerOrAdmin(
  user: AuthenticatedUser,
  resourceOwnerId: GenericId<"users">,
): void {
  if (user.role === "admin") return;
  if (user._id !== resourceOwnerId) {
    throw new Error("Forbidden: Only the owner or an admin can perform this action.");
  }
}
