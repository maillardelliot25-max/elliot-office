"use server";

import { requireAdmin } from "@/lib/adminAuth";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { generateZoneGrid } from "@/lib/zoneGrid";

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function createBeach(formData: FormData) {
  await requireAdmin();
  const name = String(formData.get("name") || "").trim();
  if (!name) return;

  const slugInput = String(formData.get("slug") || "").trim();
  const slug = slugify(slugInput || name);
  const mapWidth = Number(formData.get("mapWidth")) || 1000;
  const mapHeight = Number(formData.get("mapHeight")) || 600;

  await prisma.beach.create({
    data: {
      name,
      slug,
      region: String(formData.get("region") || "").trim(),
      description: String(formData.get("description") || "").trim() || null,
      parkingInfo: String(formData.get("parkingInfo") || "").trim() || null,
      vendorInfo: String(formData.get("vendorInfo") || "").trim() || null,
      mapWidth,
      mapHeight,
    },
  });

  revalidatePath("/admin/beaches");
  redirect("/admin/beaches");
}

export async function toggleBeachActive(beachId: string) {
  await requireAdmin();
  const beach = await prisma.beach.findUniqueOrThrow({ where: { id: beachId }, include: { _count: { select: { zones: true } } } });
  if (!beach.isActive && beach._count.zones === 0) redirect(`/admin/zones?beach=${beachId}`);
  await prisma.beach.update({ where: { id: beachId }, data: { isActive: !beach.isActive } });
  revalidatePath("/admin/beaches");
  redirect("/admin/beaches");
}

export async function generateZonesForBeach(beachId: string, formData: FormData) {
  await requireAdmin();
  const beach = await prisma.beach.findUniqueOrThrow({ where: { id: beachId } });
  const existing = await prisma.zone.count({ where: { beachId } });
  if (existing > 0) return; // don't clobber a beach that already has zones

  const rows = Math.max(1, Math.min(30, Number(formData.get("rows")) || 6));
  const cols = Math.max(1, Math.min(30, Number(formData.get("cols")) || 14));

  const zones = generateZoneGrid({
    mapWidth: beach.mapWidth,
    mapHeight: beach.mapHeight,
    rows,
    cols,
  });

  await prisma.zone.createMany({
    data: zones.map((z) => ({
      beachId,
      label: z.label,
      section: z.section,
      amenities: JSON.stringify(z.amenities),
      polygon: JSON.stringify(z.polygon),
      centroidX: z.centroidX,
      centroidY: z.centroidY,
      capacity: z.capacity,
    })),
  });

  revalidatePath("/admin/beaches");
  redirect("/admin/beaches");
}

// Major Trinidad & Tobago beaches. Created inactive with no zones: each beach
// needs its own aerial image and hand-drawn zones before it goes live.
const TT_BEACHES = [
  { name: "Maracas Bay", region: "North Coast, Trinidad" },
  { name: "Las Cuevas Bay", region: "North Coast, Trinidad" },
  { name: "Tyrico Bay", region: "North Coast, Trinidad" },
  { name: "Blanchisseuse Bay", region: "North Coast, Trinidad" },
  { name: "Macqueripe Bay", region: "Chaguaramas, Trinidad" },
  { name: "Chagville Beach", region: "Chaguaramas, Trinidad" },
  { name: "Grande Riviere", region: "North East Coast, Trinidad" },
  { name: "Toco (Salybia Bay)", region: "North East Coast, Trinidad" },
  { name: "Balandra Bay", region: "North East Coast, Trinidad" },
  { name: "Manzanilla Beach", region: "East Coast, Trinidad" },
  { name: "Mayaro Bay", region: "South East Coast, Trinidad" },
  { name: "Quinam Beach", region: "South Coast, Trinidad" },
  { name: "Los Iros Beach", region: "South West, Trinidad" },
  { name: "Vessigny Beach", region: "South West, Trinidad" },
  { name: "Store Bay", region: "South West, Tobago" },
  { name: "Pigeon Point", region: "South West, Tobago" },
  { name: "Mt. Irvine Bay", region: "West, Tobago" },
  { name: "Castara Bay", region: "North, Tobago" },
  { name: "Englishman's Bay", region: "North, Tobago" },
  { name: "King's Bay", region: "East, Tobago" },
];

export async function addTTBeaches() {
  await requireAdmin();
  const template = await prisma.beach.findFirst({
    where: { slug: { contains: "maracas" } },
    include: { packages: true, addOns: true },
  });
  for (const b of TT_BEACHES) {
    const slug = slugify(b.name);
    const exists = await prisma.beach.findFirst({
      where: { OR: [{ slug }, { name: { equals: b.name, mode: "insensitive" } }] },
    });
    if (exists) continue;
    await prisma.beach.create({
      data: {
        name: b.name,
        slug,
        region: b.region,
        isActive: false,
        mapWidth: 1000,
        mapHeight: 600,
        packages: template
          ? { create: template.packages.map(({ name, description, pricingModel, price, includes, isActive, sortOrder }) => ({ name, description, pricingModel, price, includes, isActive, sortOrder })) }
          : undefined,
        addOns: template
          ? { create: template.addOns.map(({ category, name, description, price, unit, isActive, sortOrder }) => ({ category, name, description, price, unit, isActive, sortOrder })) }
          : undefined,
      },
    });
  }
  revalidatePath("/admin/beaches");
  redirect("/admin/beaches");
}
