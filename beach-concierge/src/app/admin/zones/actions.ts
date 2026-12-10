"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";

const SECTIONS = ["FAR_LEFT", "MID_LEFT", "CENTER", "MID_RIGHT", "FAR_RIGHT"] as const;
const AMENITIES = ["SHADED", "NEAR_VENDOR_ROW", "NEAR_WATER", "NEAR_PARKING", "NEAR_BATHROOM"];

export type ZoneInput = {
  id?: string;
  label: string;
  section: string;
  amenities: string[];
  capacity: number;
  isBookable: boolean;
  kind?: string;
  rect: { x: number; y: number; w: number; h: number };
  /** Original non-rectangular outline, kept when the shape wasn't moved/resized. */
  polygon?: [number, number][];
};

function toData(z: ZoneInput) {
  const { x, y, w, h } = z.rect;
  if (![x, y, w, h].every(Number.isFinite) || w < 2 || h < 2) throw new Error("Bad rectangle");
  if (!SECTIONS.includes(z.section as (typeof SECTIONS)[number])) throw new Error("Bad section");
  const r = (n: number) => Math.round(n * 10) / 10;
  const poly =
    z.polygon && z.polygon.length >= 3 && z.polygon.every((p) => p.length === 2 && p.every(Number.isFinite))
      ? z.polygon.map(([px, py]) => [r(px), r(py)])
      : [[r(x), r(y)], [r(x + w), r(y)], [r(x + w), r(y + h)], [r(x), r(y + h)]];
  return {
    label: z.label.trim().slice(0, 40) || "Zone",
    section: z.section as (typeof SECTIONS)[number],
    amenities: JSON.stringify(z.amenities.filter((a) => AMENITIES.includes(a))),
    polygon: JSON.stringify(poly),
    centroidX: r(x + w / 2),
    centroidY: r(y + h / 2),
    capacity: Math.max(1, Math.min(100, Math.round(z.capacity) || 6)),
    isBookable: !!z.isBookable,
    kind: z.kind === "PARKING" ? "PARKING" : "SAND",
  };
}

function refresh(beachId: string) {
  revalidatePath(`/admin/zones`);
  revalidatePath(`/book`, "layout");
  void beachId;
}

export async function upsertZone(beachId: string, z: ZoneInput): Promise<{ ok: boolean; error?: string; id?: string }> {
  await requireAdmin();
  try {
    const data = toData(z);
    const row = z.id
      ? await prisma.zone.update({ where: { id: z.id }, data })
      : await prisma.zone.create({ data: { ...data, beachId } });
    refresh(beachId);
    return { ok: true, id: row.id };
  } catch (e) {
    const msg = (e as Error).message;
    return { ok: false, error: msg.includes("Unique") ? "That label is already used on this beach" : msg.split("\n").pop() };
  }
}

export async function deleteZone(beachId: string, zoneId: string): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const bookings = await prisma.booking.count({ where: { zoneId } });
  if (bookings > 0) return { ok: false, error: `This zone has ${bookings} booking(s). Mark it not bookable instead.` };
  await prisma.zone.delete({ where: { id: zoneId } });
  refresh(beachId);
  return { ok: true };
}

export async function setBeachImage(beachId: string, dataUrl: string, width: number, height: number) {
  await requireAdmin();
  if (dataUrl && !/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl) && !/^https:\/\//.test(dataUrl)) {
    return { ok: false, error: "Not an image" };
  }
  if (dataUrl.length > 4_000_000) return { ok: false, error: "Image too large" };
  await prisma.beach.update({
    where: { id: beachId },
    data: { mapImageUrl: dataUrl || null, mapWidth: Math.round(width), mapHeight: Math.round(height) },
  });
  refresh(beachId);
  return { ok: true };
}
