import type { AppMode } from "@/types"

/** The fields that decide which section a notification belongs to. */
interface SectionedNotification {
  type: string
  relatedHref: string | null
}

/**
 * Deals and Shipments keep separate notification feeds. Shipment events — and wallet notices about
 * label invoices, which link to the Shipments page — belong to Shipment; security notices show in both;
 * everything else (deals, chats, deal payouts) belongs to Deal.
 */
export function notificationSection(n: SectionedNotification): AppMode | "both" {
  if (n.type === "security") return "both"
  if (n.type === "shipment") return "ship"
  if (n.relatedHref && n.relatedHref.replace(/\/+$/, "").startsWith("/dashboard/shipments")) return "ship"
  return "deal"
}

export function isInSection(n: SectionedNotification, section: AppMode): boolean {
  const s = notificationSection(n)
  return s === "both" || s === section
}
