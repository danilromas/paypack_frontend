import { describe, expect, it } from "vitest"
import { looksLikePdf, nextStepFor, sanitizeAttachmentName, validateDealCreatePayload } from "../lib/deals"
import { isInSection, notificationSection } from "../lib/notification-sections"

describe("notification sections", () => {
  it("puts shipment notifications in the Shipments section only", () => {
    const n = { type: "shipment", relatedHref: "/dashboard/shipments/" } as const
    expect(notificationSection(n)).toBe("ship")
    expect(isInSection(n, "ship")).toBe(true)
    expect(isInSection(n, "deal")).toBe(false)
  })

  it("puts deal notifications in the Deals section only", () => {
    const n = { type: "deal", relatedHref: "/dashboard/deals/" } as const
    expect(notificationSection(n)).toBe("deal")
    expect(isInSection(n, "ship")).toBe(false)
  })

  it("routes by link when the type is generic", () => {
    expect(notificationSection({ type: "system", relatedHref: "/dashboard/shipments/?id=1" })).toBe("ship")
  })

  it("shows security notifications in both sections", () => {
    const n = { type: "security", relatedHref: null } as const
    expect(isInSection(n, "deal")).toBe(true)
    expect(isInSection(n, "ship")).toBe(true)
  })
})

describe("deal attachments", () => {
  it("keeps a readable name and always ends in .pdf", () => {
    expect(sanitizeAttachmentName("Service contract (v2).pdf")).toBe("Service contract (v2).pdf")
    expect(sanitizeAttachmentName("../../etc/passwd")).toBe("etc passwd.pdf")
    expect(sanitizeAttachmentName('evil"name\r\n.PDF')).toBe("evilname.pdf")
    expect(sanitizeAttachmentName("Договор.pdf")).toBe("Договор.pdf")
    expect(sanitizeAttachmentName("")).toBe("document.pdf")
  })

  it("recognises PDFs by their header, not their name", () => {
    expect(looksLikePdf(new TextEncoder().encode("%PDF-1.7\n..."))).toBe(true)
    expect(looksLikePdf(new TextEncoder().encode("<html>not a pdf"))).toBe(false)
    expect(looksLikePdf(new Uint8Array())).toBe(false)
  })
})

describe("deals without shipping", () => {
  const base = { counterpartyJoined: true, shippedAt: undefined, deliveredAt: undefined, hasRated: false }

  it("asks the seller to hand over instead of ship", () => {
    expect(nextStepFor({ ...base, status: "escrow", myRole: "seller", requiresShipping: false })).toEqual({
      mine: true,
      label: "Hand over / mark done",
    })
    expect(nextStepFor({ ...base, status: "escrow", myRole: "seller", requiresShipping: true })?.label).toBe("Ship the item")
  })

  it("asks the buyer to confirm it's done", () => {
    const step = nextStepFor({ ...base, status: "shipped", myRole: "buyer", requiresShipping: false })
    expect(step).toEqual({ mine: true, label: "Confirm it's done" })
  })

  it("rejects a non-boolean requiresShipping", () => {
    const payload = { title: "Logo design", price: 100, shippingPrice: 0, currency: "EUR", role: "seller", counterparty: "x" }
    expect(validateDealCreatePayload({ ...payload, requiresShipping: false } as never)).toBeNull()
    expect(validateDealCreatePayload({ ...payload, requiresShipping: "no" } as never)).toBe("Invalid requiresShipping")
  })
})
