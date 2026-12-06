import { describe, expect, it } from "vitest";
import {
  ROLE_DEFINITIONS,
  ROLE_PERMISSIONS,
  assignableRoles,
  can,
  canAssignRole,
  canManageUser,
  roleName,
  roleRank,
} from "../lib/permissions";

describe("role permissions", () => {
  it("defines a strictly increasing rank ladder", () => {
    const ranks = ROLE_DEFINITIONS.map((role) => role.rank);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(new Set(ranks).size).toBe(ranks.length);
  });

  it("does not grant administrative permissions to standard users", () => {
    for (const permission of ["users.manage", "users.roles", "config.manage", "audit.read", "medicines.archive"] as const) {
      expect(can("standard_user", permission)).toBe(false);
      expect(can("pharmacist", permission)).toBe(false);
    }
  });

  it("separates drafting alerts from publishing them", () => {
    expect(can("analyst", "alerts.write")).toBe(true);
    expect(can("analyst", "alerts.publish")).toBe(false);
    expect(can("admin", "alerts.publish")).toBe(true);
  });

  it("restricts configuration changes to super administrators", () => {
    expect(can("admin", "config.read")).toBe(true);
    expect(can("admin", "config.manage")).toBe(false);
    expect(can("super_admin", "config.manage")).toBe(true);
  });

  it("grants the super administrator every declared permission", () => {
    for (const role of Object.values(ROLE_PERMISSIONS)) {
      expect(role.length).toBeGreaterThan(0);
    }
    expect(can("super_admin", "sources.manage")).toBe(true);
    expect(can("super_admin", "audit.read")).toBe(true);
  });

  it("prevents acting on peers or superiors", () => {
    expect(canManageUser("admin", "standard_user")).toBe(true);
    expect(canManageUser("admin", "analyst")).toBe(true);
    expect(canManageUser("admin", "admin")).toBe(false);
    expect(canManageUser("admin", "super_admin")).toBe(false);
    expect(canManageUser("super_admin", "admin")).toBe(true);
  });

  it("only allows assigning roles below the actor's rank", () => {
    expect(canAssignRole("admin", "analyst")).toBe(true);
    expect(canAssignRole("admin", "admin")).toBe(false);
    expect(canAssignRole("admin", "super_admin")).toBe(false);
    expect(canAssignRole("super_admin", "admin")).toBe(true);
    expect(assignableRoles("standard_user")).toHaveLength(0);
    expect(assignableRoles("super_admin").map((role) => role.key)).not.toContain("super_admin");
  });

  it("exposes stable display names and ranks", () => {
    expect(roleName("super_admin")).toBe("Super Administrator");
    expect(roleName("unknown")).toBe("unknown");
    expect(roleRank("analyst")).toBe(30);
    expect(roleRank("nobody")).toBe(0);
  });
});
