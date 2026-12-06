import { audit } from "@/lib/audit";
import { clientIp, json, parseBody, route } from "@/lib/api";
import { requirePermission, userById } from "@/lib/auth";
import { one, run } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { canAssignRole, canManageUser, roleName, roleRank } from "@/lib/permissions";
import { userUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export const PATCH = route<Context>(async (request, context) => {
  const actor = await requirePermission("users.manage");
  const { id } = await context.params;
  const targetId = Number(id);

  const target = await one<{ id: number; email: string; name: string; status: string; role_key: string }>(
    "SELECT u.id, u.email, u.name, u.status, r.key AS role_key FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?",
    targetId
  );
  if (!target) throw new ApiError(404, "User not found.", "not_found");
  if (target.id === actor.id) {
    throw new ApiError(400, "You cannot modify your own role or status from this console.", "self_modification");
  }
  if (!canManageUser(actor.roleKey, target.role_key)) {
    throw new ApiError(403, "You cannot modify an account at or above your own role rank.", "rank_restriction");
  }

  const body = await parseBody(request, userUpdateSchema);
  if (!body.role && !body.status) {
    throw new ApiError(422, "Provide a role or status change.", "empty_change");
  }

  if (body.role) {
    await requirePermission("users.roles");
    if (!canAssignRole(actor.roleKey, body.role)) {
      throw new ApiError(403, "You cannot assign a role at or above your own rank.", "rank_restriction");
    }
    if (target.role_key === "super_admin" && body.role !== "super_admin") {
      const remaining = await one<{ count: number }>(
        "SELECT COUNT(*) AS count FROM users u JOIN roles r ON r.id = u.role_id WHERE r.key = 'super_admin' AND u.status = 'active' AND u.id != ?",
        target.id
      );
      if (Number(remaining?.count ?? 0) === 0) {
        throw new ApiError(400, "The last active Super Administrator cannot be demoted.", "last_super_admin");
      }
    }
    await run(
      "UPDATE users SET role_id = (SELECT id FROM roles WHERE key = ?), updated_at = datetime('now') WHERE id = ?",
      body.role,
      target.id
    );
  }

  if (body.status && body.status !== target.status) {
    if (body.status === "suspended") {
      await run("UPDATE users SET status = 'suspended', updated_at = datetime('now') WHERE id = ?", target.id);
      await run("DELETE FROM sessions WHERE user_id = ?", target.id);
    } else {
      await run(
        "UPDATE users SET status = 'active', failed_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?",
        target.id
      );
    }
  }

  await audit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: body.role ? "user.role_changed" : "user.status_changed",
    entityType: "user",
    entityId: target.id,
    metadata: {
      targetEmail: target.email,
      previousRole: target.role_key,
      nextRole: body.role ?? target.role_key,
      previousStatus: target.status,
      nextStatus: body.status ?? target.status,
      reason: body.reason ?? null,
      actorRank: roleRank(actor.roleKey),
      targetRankBefore: roleRank(target.role_key),
    },
    ip: clientIp(request),
  });

  const updated = await userById(target.id);
  return json({ user: updated, roleLabel: updated ? roleName(updated.roleKey) : null });
});
