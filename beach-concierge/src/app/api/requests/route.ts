import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const last = new Map<string, number>(); // bookingId -> last request time (spam guard)

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const bookingId = String(body?.bookingId || "");
  const type = String(body?.type || "");
  if (!["RING", "ORDER", "SOS"].includes(type)) return NextResponse.json({ error: "Bad type" }, { status: 400 });
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, beachId: true, status: true } });
  if (!booking || booking.status === "CANCELLED") return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  const now = Date.now();
  if (type !== "SOS" && now - (last.get(bookingId) ?? 0) < 20_000)
    return NextResponse.json({ error: "Please wait a few seconds before ringing again" }, { status: 429 });
  last.set(bookingId, now);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const r = await prisma.serviceRequest.create({
    data: {
      bookingId,
      beachId: booking.beachId,
      type,
      message: body?.message ? String(body.message).slice(0, 500) : null,
      lat: num(body?.lat),
      lng: num(body?.lng),
    },
  });
  return NextResponse.json({ ok: true, id: r.id });
}
