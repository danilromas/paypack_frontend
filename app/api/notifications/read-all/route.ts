import { NextResponse } from "next/server"
import { and, eq, inArray, isNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { notifications } from "@/db/schema"
import { getCurrentUser } from "@/lib/auth/session"
import { isUuid } from "@/lib/ids"

/**
 * Marks the user's unread notifications as read. With `ids` in the body only those are marked —
 * the Deal and Shipment feeds are cleared separately.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 })
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { ids?: unknown }
    const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === "string" && isUuid(id)) : null
    if (ids && ids.length === 0) return NextResponse.json({ ok: true })
    if (ids && ids.length > 500) return NextResponse.json({ error: "Too many notifications" }, { status: 400 })

    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.userId, user.id),
          isNull(notifications.readAt),
          ...(ids ? [inArray(notifications.id, ids)] : []),
        ),
      )

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("POST /api/notifications/read-all failed", error)
    return NextResponse.json({ error: "Failed to update notifications" }, { status: 500 })
  }
}
