import { formatDistanceToNow } from "date-fns"
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** ISO timestamps from API → relative label; passthrough if invalid. */
export function formatDealRelativeTime(isoOrText: string) {
  const d = new Date(isoOrText)
  if (Number.isNaN(d.getTime())) return isoOrText
  return formatDistanceToNow(d, { addSuffix: true })
}

export function formatDealDateTime(isoOrText: string) {
  const d = new Date(isoOrText)
  if (Number.isNaN(d.getTime())) return isoOrText
  // Fixed English locale: the UI is English, so dates shouldn't follow the browser's language.
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d)
}
