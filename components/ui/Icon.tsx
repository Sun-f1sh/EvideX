import type { SVGProps } from "react";

export type IconName =
  | "dashboard"
  | "verify"
  | "scan"
  | "database"
  | "alerts"
  | "analytics"
  | "history"
  | "reports"
  | "sources"
  | "settings"
  | "admin"
  | "users"
  | "logout"
  | "search"
  | "chevronDown"
  | "chevronLeft"
  | "chevronRight"
  | "menu"
  | "close"
  | "download"
  | "plus"
  | "trash"
  | "edit"
  | "refresh"
  | "check"
  | "info"
  | "warning"
  | "external"
  | "arrowRight"
  | "arrowUpRight"
  | "upload"
  | "mail"
  | "camera"
  | "shield"
  | "clock"
  | "globe"
  | "filter"
  | "lock"
  | "file"
  | "medical";

const PATHS: Record<IconName, string> = {
  dashboard: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  verify: "M12 3l7 2.8v5.4c0 4.3-2.9 7.9-7 9.3-4.1-1.4-7-5-7-9.3V5.8zM8.8 11.8l2.2 2.2 4.4-4.6",
  scan: "M4 8V5.5A1.5 1.5 0 015.5 4H8M16 4h2.5A1.5 1.5 0 0120 5.5V8M20 16v2.5a1.5 1.5 0 01-1.5 1.5H16M8 20H5.5A1.5 1.5 0 014 18.5V16M4 12h16",
  database: "M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  alerts: "M12 4l8.5 15h-17zM12 9.5v4M12 16.6v.1",
  analytics: "M4 20V9M10 20V4M16 20v-7M22 20H2",
  history: "M12 7v5l3 2M20.5 12a8.5 8.5 0 11-2.6-6.1M20.5 4v4h-4",
  reports: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6M9 8h2",
  sources: "M9 3v5M15 3v5M7 8h10v4a5 5 0 01-10 0zM12 17v4",
  settings: "M4 7h8M16 7h4M7 4v6M4 17h4M12 17h8M17 14v6",
  admin: "M5 11V8a7 7 0 0114 0v3M4 11h16v9H4zM12 15v2",
  users: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM3 20a6 6 0 0112 0M16.5 4.6a3.5 3.5 0 010 6.3M18 14.5a5.5 5.5 0 013 5.5",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h9",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4",
  chevronDown: "M5 9l7 7 7-7",
  chevronLeft: "M15 5l-7 7 7 7",
  chevronRight: "M9 5l7 7-7 7",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  download: "M12 4v11M8 11l4 4 4-4M5 20h14",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  edit: "M4 20h4L20 8l-4-4L4 16zM14 6l4 4",
  refresh: "M20 11a8 8 0 10-2.3 6.3M20 4v6h-6",
  check: "M5 12.5l4.5 4.5L19 7",
  info: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 8v.1",
  warning: "M12 4l8.5 15h-17zM12 9v4.5M12 16.4v.1",
  external: "M14 4h6v6M20 4l-8 8M18 14v6H4V6h6",
  arrowRight: "M4 12h15M13 6l6 6-6 6",
  arrowUpRight: "M7 17L17 7M8 7h9v9",
  upload: "M12 20V9M8 12l4-4 4 4M5 4h14",
  mail: "M3 6h18v12H3zM3 6l9 7 9-7",
  camera: "M4 8h3l1.5-2h7L17 8h3v11H4zM12 16.5a3.3 3.3 0 100-6.6 3.3 3.3 0 000 6.6z",
  shield: "M12 3l7 3v5.5c0 4.3-2.9 7.9-7 9.5-4.1-1.6-7-5.2-7-9.5V6z",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2",
  globe: "M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.5 2.4 3.8 5.6 3.8 9s-1.3 6.6-3.8 9c-2.5-2.4-3.8-5.6-3.8-9S9.5 5.4 12 3z",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
  lock: "M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 017 0v3",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  medical: "M12 4v16M4 12h16",
};

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
  filled?: boolean;
}

export function Icon({ name, size = 18, strokeWidth = 1.5, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
