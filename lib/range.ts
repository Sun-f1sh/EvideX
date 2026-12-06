import { ApiError } from "./errors";

/** Parses and bounds the analytics date range (maximum 366 days). */
export function rangeFromParams(params: URLSearchParams): { from: string; to: string } {
  const today = new Date();
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  const to = params.get("to") ?? iso(today);
  const defaultFrom = new Date(today.getTime() - 29 * 86_400_000);
  const from = params.get("from") ?? iso(defaultFrom);
  const pattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!pattern.test(from) || !pattern.test(to)) {
    throw new ApiError(422, "Dates must use YYYY-MM-DD.", "invalid_range");
  }
  const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (Number.isNaN(span) || span < 0) throw new ApiError(422, "The start date must precede the end date.", "invalid_range");
  if (span > 366) throw new ApiError(422, "Select a range of 366 days or fewer.", "range_too_large");
  return { from, to };
}
