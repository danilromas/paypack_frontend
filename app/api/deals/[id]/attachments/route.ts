import { NextResponse } from "next/server"
import { asc, count, eq } from "drizzle-orm"
import { isUuid } from "@/lib/ids"
import { db } from "@/lib/db"
import { dealAttachments, deals, users } from "@/db/schema"
import { getCurrentUser, restrictionError } from "@/lib/auth/session"
import { getParticipantRole } from "@/lib/deals-access"
import { notifyOtherParticipants } from "@/lib/notifications"
import { logDealEvent } from "@/lib/deal-events"
import {
  MAX_ATTACHMENTS_PER_DEAL,
  MAX_ATTACHMENT_BYTES,
  looksLikePdf,
  sanitizeAttachmentName,
  type DealAttachmentDTO,
} from "@/lib/deals"

/** Documents on a deal, without their contents. Participants only. */
export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })

  try {
    const { id } = await context.params
    if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
    if (!(await getParticipantRole(id, user.id))) return NextResponse.json({ error: "Deal not found" }, { status: 404 })

    const rows = await db
      .select({
        id: dealAttachments.id,
        fileName: dealAttachments.fileName,
        sizeBytes: dealAttachments.sizeBytes,
        uploadedByUserId: dealAttachments.uploadedByUserId,
        uploadedByName: users.name,
        createdAt: dealAttachments.createdAt,
      })
      .from(dealAttachments)
      .leftJoin(users, eq(users.id, dealAttachments.uploadedByUserId))
      .where(eq(dealAttachments.dealId, id))
      .orderBy(asc(dealAttachments.createdAt))

    const result: DealAttachmentDTO[] = rows.map((r) => ({
      ...r,
      uploadedByName: r.uploadedByName ?? null,
      createdAt: r.createdAt.toISOString(),
    }))
    return NextResponse.json(result)
  } catch (error) {
    console.error("GET /api/deals/[id]/attachments failed", error)
    return NextResponse.json({ error: "Failed to load documents" }, { status: 500 })
  }
}

/** Either participant attaches a PDF (multipart field "file"), e.g. a service contract. */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
  const restricted = restrictionError(user)
  if (restricted) return NextResponse.json(restricted, { status: 403 })

  try {
    const { id } = await context.params
    if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
    if (!(await getParticipantRole(id, user.id))) return NextResponse.json({ error: "Deal not found" }, { status: 404 })

    const deal = (await db.select({ status: deals.status, title: deals.title }).from(deals).where(eq(deals.id, id)).limit(1))[0]
    if (!deal) return NextResponse.json({ error: "Deal not found" }, { status: 404 })
    if (deal.status === "cancelled") {
      return NextResponse.json({ error: "Documents can't be added to a cancelled deal" }, { status: 409 })
    }

    const form = await req.formData().catch(() => null)
    const file = form?.get("file")
    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "Choose a PDF file to upload" }, { status: 400 })
    }
    if (file.size === 0) return NextResponse.json({ error: "The file is empty" }, { status: 400 })
    if (file.size > MAX_ATTACHMENT_BYTES) {
      return NextResponse.json({ error: `The PDF is too large — up to ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB` }, { status: 413 })
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!looksLikePdf(bytes)) {
      return NextResponse.json({ error: "Only PDF files can be attached" }, { status: 400 })
    }

    const [{ total }] = await db.select({ total: count() }).from(dealAttachments).where(eq(dealAttachments.dealId, id))
    if (total >= MAX_ATTACHMENTS_PER_DEAL) {
      return NextResponse.json({ error: `A deal can hold up to ${MAX_ATTACHMENTS_PER_DEAL} documents` }, { status: 409 })
    }

    const fileName = sanitizeAttachmentName(file.name || "document.pdf")
    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(dealAttachments)
        .values({
          dealId: id,
          uploadedByUserId: user.id,
          fileName,
          contentType: "application/pdf",
          sizeBytes: bytes.length,
          data: Buffer.from(bytes),
        })
        .returning({ id: dealAttachments.id, createdAt: dealAttachments.createdAt })
      await logDealEvent(tx, { dealId: id, actorUserId: user.id, type: "document_added", message: fileName })
      await notifyOtherParticipants(tx, id, user.id, {
        type: "deal",
        title: `New document on "${deal.title}"`,
        description: `${user.name} attached ${fileName}`,
        relatedHref: "/dashboard/deals/",
      })
      return inserted[0]
    })

    const dto: DealAttachmentDTO = {
      id: created.id,
      fileName,
      sizeBytes: bytes.length,
      uploadedByUserId: user.id,
      uploadedByName: user.name,
      createdAt: created.createdAt.toISOString(),
    }
    return NextResponse.json(dto, { status: 201 })
  } catch (error) {
    console.error("POST /api/deals/[id]/attachments failed", error)
    return NextResponse.json({ error: "Failed to upload the document" }, { status: 500 })
  }
}
