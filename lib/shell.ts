/** Tiny client-safe helpers used by the navigation shells. */
export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

/** Kept for symmetry with future role styling; returns an empty class list today. */
export function roleTone(_roleKey: string): string {
  return "";
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
