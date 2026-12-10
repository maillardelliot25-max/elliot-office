import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { parseZone } from "@/lib/parse";
import { formatDateLong } from "@/lib/date";
import { VENDOR_CATEGORIES, parseMenu, wazeUrl, googleMapsUrl } from "@/lib/places";
import { BeachDayPanel } from "./BeachDayPanel";

export default async function BeachDayPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { beach: { include: { zones: true, vendors: { where: { isPublic: true }, orderBy: { name: "asc" } } } }, zone: true },
  });
  if (!booking) notFound();
  const b = booking.beach;
  const bounds =
    b.boundsNorth != null && b.boundsSouth != null && b.boundsEast != null && b.boundsWest != null
      ? { n: b.boundsNorth, s: b.boundsSouth, e: b.boundsEast, w: b.boundsWest }
      : null;
  const vendors = b.vendors.map((v) => ({
    id: v.id, name: v.name, category: v.category, hours: v.hours, mapX: v.mapX, mapY: v.mapY, menu: parseMenu(v.menu),
  }));

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-slate-900">Your beach day</h1>
      <p className="text-sm text-slate-500">
        {b.name} · {formatDateLong(booking.date)} · Zone <strong>{booking.zone.label}</strong> · {booking.clientName}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <a href={wazeUrl(b)} target="_blank" rel="noopener" className="rounded-full bg-sky-500 px-4 py-2 text-sm font-semibold text-white">🚗 Open in Waze</a>
        <a href={googleMapsUrl(b)} target="_blank" rel="noopener" className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">🗺️ Google Maps</a>
      </div>

      <BeachDayPanel
        bookingId={booking.id}
        mapWidth={b.mapWidth}
        mapHeight={b.mapHeight}
        mapImageUrl={b.mapImageUrl}
        zones={b.zones.map(parseZone)}
        myZoneId={booking.zoneId}
        myParkingId={booking.parkingZoneId}
        bounds={bounds}
        vendors={vendors}
      />

      <h2 className="mt-8 text-lg font-semibold text-slate-900">Food &amp; drinks nearby</h2>
      <p className="text-sm text-slate-500">Tell your runner what you want with the 🔔 button. Alcohol comes from our partner bar.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {vendors.map((v) => (
          <div key={v.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-semibold text-slate-900">{VENDOR_CATEGORIES[v.category]?.icon ?? "📍"} {v.name}</p>
            <p className="text-xs text-slate-500">{VENDOR_CATEGORIES[v.category]?.label ?? v.category}{v.hours ? ` · ${v.hours}` : ""}</p>
            <ul className="mt-2 space-y-0.5 text-sm text-slate-700">
              {v.menu.map((m, i) => (
                <li key={i} className="flex justify-between gap-2"><span>{m.name}</span>{m.price != null && <span className="text-slate-500">TT${m.price}</span>}</li>
              ))}
            </ul>
          </div>
        ))}
        {vendors.length === 0 && <p className="text-sm text-slate-400">Vendor list coming soon.</p>}
      </div>
    </div>
  );
}
