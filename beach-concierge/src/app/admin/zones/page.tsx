import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ZoneEditor, type EditorZone } from "./ZoneEditor";

export default async function ZonesAdminPage({ searchParams }: { searchParams: Promise<{ beach?: string }> }) {
  const { beach: beachId } = await searchParams;
  const beaches = await prisma.beach.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const beach = beachId
    ? await prisma.beach.findUnique({ where: { id: beachId }, include: { zones: { orderBy: { label: "asc" } } } })
    : null;

  const zones: EditorZone[] = (beach?.zones ?? []).map((z) => {
    const pts = JSON.parse(z.polygon) as [number, number][];
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return {
      id: z.id,
      label: z.label,
      section: z.section,
      amenities: JSON.parse(z.amenities) as string[],
      capacity: z.capacity,
      isBookable: z.isBookable,
      kind: z.kind,
      rect: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) },
      polygon: pts,
    };
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Draw zones</h1>
      <p className="mt-1 text-sm text-slate-500">
        Upload this beach&apos;s own satellite or aerial photo, then drag rectangles where customers can be placed.
        Every beach gets its own map and its own zones.
      </p>
      <div className="mt-4 flex flex-wrap gap-1">
        {beaches.map((b) => (
          <Link
            key={b.id}
            href={`/admin/zones?beach=${b.id}`}
            className={`rounded-full px-3 py-1 text-sm ${b.id === beachId ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
          >
            {b.name}
          </Link>
        ))}
      </div>
      {beach ? (
        <ZoneEditor
          key={beach.id}
          beachId={beach.id}
          mapWidth={beach.mapWidth}
          mapHeight={beach.mapHeight}
          mapImageUrl={beach.mapImageUrl}
          zones={zones}
        />
      ) : (
        <p className="mt-6 text-sm text-slate-500">Pick a beach above.</p>
      )}
    </div>
  );
}
