import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { isUuid } from "@/lib/ids"
import { db } from "@/lib/db"
import { dealAttachments, deals } from "@/db/schema"
import { getCurrentUser } from "@/lib/auth/session"
import { getParticipantRole } from "@/lib/deals-access"
import { logDealEvent } from "@/lib/deal-events"

type Params = { params: Promise<{ id: string; attachmentId: string }> }

/** Downloads one document. Only the deal's participants can read it. */
export async function GET(req: Request, context: Params) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })

  try {
    const { id, attachmentId } = await context.params
    if (!isUuid(id) || !isUuid(attachmentId)) return NextResponse.json({ error: "Not found" }, { status: 404 })
    if (!(await getParticipantRole(id, user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const row = (
      await db
        .select({ fileName: dealAttachments.fileName, data: dealAttachments.data })
        .from(dealAttachments)
        .where(and(eq(dealAttachments.id, attachmentId), eq(dealAttachments.dealId, id)))
        .limit(1)
    )[0]
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 })

    // ?download=1 saves the file; otherwise the browser opens it in its PDF viewer.
    const disposition = new URL(req.url).searchParams.get("download") === "1" ? "attachment" : "inline"
    const asciiName = row.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")
    return new NextResponse(new Uint8Array(row.data), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(row.data.length),
        "Content-Disposition": `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error("GET /api/deals/[id]/attachments/[attachmentId] failed", error)
    return NextResponse.json({ error: "Failed to download the document" }, { status: 500 })
  }
}

/** The uploader removes their own document while the deal is still open. */
export async function DELETE(_req: Request, context: Params) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 })

  try {
    const { id, attachmentId } = await context.params
    if (!isUuid(id) || !isUuid(attachmentId)) return NextResponse.json({ error: "Not found" }, { status: 404 })
    if (!(await getParticipantRole(id, user.id))) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const deal = (await db.select({ status: deals.status }).from(deals).where(eq(deals.id, id)).limit(1))[0]
    if (deal?.status === "completed" || deal?.status === "disputed") {
      // Finished or contested deals keep their paperwork, so support can rely on it.
      return NextResponse.json({ error: "Documents stay on completed or disputed deals" }, { status: 409 })
    }

    const removed = await db.transaction(async (tx) => {
      const rows = await tx
        .delete(dealAttachments)
        .where(
          and(
            eq(dealAttachments.id, attachmentId),
            eq(dealAttachments.dealId, id),
            eq(dealAttachments.uploadedByUserId, user.id),
          ),
        )
        .returning({ fileName: dealAttachments.fileName })
      if (!rows[0]) return null
      await logDealEvent(tx, { dealId: id, actorUserId: user.id, type: "document_removed", message: rows[0].fileName })
      return rows[0]
    })
    if (!removed) {
      return NextResponse.json({ error: "Only the person who uploaded a document can remove it" }, { status: 403 })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("DELETE /api/deals/[id]/attachments/[attachmentId] failed", error)
    return NextResponse.json({ error: "Failed to remove the document" }, { status: 500 })
  }
}
