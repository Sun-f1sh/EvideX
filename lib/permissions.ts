/**
 * Role and permission definitions. This module is the single source of truth and
 * is imported by both the server (authorisation checks) and the client (UI affordances).
 * Client affordances are cosmetic only — every mutation re-checks on the server.
 */

export const ROLE_DEFINITIONS = [
  {
    key: "standard_user",
    name: "Standard User",
    rank: 10,
    description: "General access: verify medicines, read the reference database, alerts and own reports.",
  },
  {
    key: "pharmacist",
    name: "Pharmacist / Professional",
    rank: 20,
    description: "Professional access for pharmacy workflows, including batch-level review and exports.",
  },
  {
    key: "analyst",
    name: "Analyst",
    rank: 30,
    description: "Regulatory intelligence work: alert intake, source synchronisation and all verification records.",
  },
  {
    key: "admin",
    name: "Administrator",
    rank: 40,
    description: "Operational administration: users, medicine records, alert publication and configuration review.",
  },
  {
    key: "super_admin",
    name: "Super Administrator",
    rank: 50,
    description: "Full platform authority including data-source credentials, configuration and audit access.",
  },
] as const;

export type RoleKey = (typeof ROLE_DEFINITIONS)[number]["key"];

export const PERMISSIONS = [
  { key: "medicines.read", description: "Read medicine and batch reference records" },
  { key: "medicines.write", description: "Create and edit medicine records" },
  { key: "medicines.archive", description: "Archive medicine records" },
  { key: "alerts.read", description: "Read regulatory alerts" },
  { key: "alerts.write", description: "Create and edit alert records" },
  { key: "alerts.publish", description: "Publish and archive alerts" },
  { key: "sources.read", description: "Read data source configuration and sync logs" },
  { key: "sources.manage", description: "Enable, disable and configure data sources" },
  { key: "sources.sync", description: "Trigger source synchronisation jobs" },
  { key: "verification.create", description: "Run medicine verifications" },
  { key: "verification.read_own", description: "Read own verification history" },
  { key: "verification.read_all", description: "Read all users' verification records" },
  { key: "reports.read_own", description: "Read own verification reports" },
  { key: "reports.read_all", description: "Read all verification reports" },
  { key: "analytics.read", description: "Read aggregate analytics" },
  { key: "users.read", description: "Read the user directory" },
  { key: "users.manage", description: "Suspend and reactivate accounts" },
  { key: "users.roles", description: "Assign roles below own rank" },
  { key: "config.read", description: "Read platform configuration" },
  { key: "config.manage", description: "Change platform configuration" },
  { key: "audit.read", description: "Read the immutable audit log" },
  { key: "system.jobs", description: "Inspect and retry background jobs" },
] as const;

export type Permission = (typeof PERMISSIONS)[number]["key"];

export const ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  standard_user: [
    "medicines.read",
    "alerts.read",
    "sources.read",
    "verification.create",
    "verification.read_own",
    "reports.read_own",
    "analytics.read",
  ],
  pharmacist: [
    "medicines.read",
    "alerts.read",
    "sources.read",
    "verification.create",
    "verification.read_own",
    "reports.read_own",
    "analytics.read",
  ],
  analyst: [
    "medicines.read",
    "alerts.read",
    "alerts.write",
    "sources.read",
    "sources.sync",
    "verification.create",
    "verification.read_own",
    "verification.read_all",
    "reports.read_own",
    "reports.read_all",
    "analytics.read",
    "system.jobs",
  ],
  admin: [
    "medicines.read",
    "medicines.write",
    "medicines.archive",
    "alerts.read",
    "alerts.write",
    "alerts.publish",
    "sources.read",
    "sources.sync",
    "verification.create",
    "verification.read_own",
    "verification.read_all",
    "reports.read_own",
    "reports.read_all",
    "analytics.read",
    "users.read",
    "users.manage",
    "users.roles",
    "config.read",
    "audit.read",
    "system.jobs",
  ],
  super_admin: PERMISSIONS.map((permission) => permission.key),
};

export function can(roleKey: string, permission: Permission): boolean {
  const list = ROLE_PERMISSIONS[roleKey as RoleKey];
  return Boolean(list && list.includes(permission));
}

export function roleRank(roleKey: string): number {
  return ROLE_DEFINITIONS.find((role) => role.key === roleKey)?.rank ?? 0;
}

export function roleName(roleKey: string): string {
  return ROLE_DEFINITIONS.find((role) => role.key === roleKey)?.name ?? roleKey;
}

/** An actor may only act on accounts strictly below their own rank. */
export function canManageUser(actorRole: string, targetRole: string): boolean {
  return roleRank(actorRole) > roleRank(targetRole);
}

/** Role assignment is only possible for roles strictly below the actor's rank. */
export function canAssignRole(actorRole: string, nextRole: string): boolean {
  return roleRank(actorRole) > roleRank(nextRole);
}

export function assignableRoles(actorRole: string) {
  return ROLE_DEFINITIONS.filter((role) => roleRank(actorRole) > role.rank);
}
