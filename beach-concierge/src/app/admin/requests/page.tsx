import { prisma } from "@/lib/prisma";
import { setRequestStatus } from "./actions";
import { AutoRefresh } from "./AutoRefresh";

function sixHoursAgo() {
  return new Date(Date.now() - 6 * 3600_000);
}

export default async function RequestsPage() {
  const since = sixHoursAgo();
  const reqs = await prisma.serviceRequest.findMany({
    where: { OR: [{ status: { not: "DONE" } }, { createdAt: { gte: since } }] },
    include: { booking: { include: { zone: true } }, beach: true },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 100,
  });
  return (
    <div>
      <AutoRefresh />
      <h1 className="text-2xl font-bold text-slate-900">Live requests</h1>
      <p className="mt-1 text-sm text-slate-500">Rings and SOS alerts from customers on the beach. Updates every 10 seconds.</p>
      <div className="mt-4 space-y-2">
        {reqs.map((r) => (
          <div key={r.id} className={`rounded-xl border p-4 ${r.type === "SOS" && r.status !== "DONE" ? "border-red-400 bg-red-50" : r.status === "DONE" ? "border-slate-100 bg-white opacity-60" : "border-amber-300 bg-amber-50"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-slate-900">
                {r.type === "SOS" ? "🆘 SOS" : "🔔 Ring"} · {r.beach.name} · Zone {r.booking.zone.label} · {r.booking.clientName}
                <a href={`tel:${r.booking.clientPhone}`} className="ml-2 text-sm font-normal text-sky-700 underline">{r.booking.clientPhone}</a>
              </p>
              <span className="text-xs text-slate-500">{r.createdAt.toLocaleTimeString("en-TT", { timeZone: "America/Port_of_Spain" })} · {r.status.replace("_", " ")}</span>
            </div>
            {r.message && <p className="mt-1 text-sm text-slate-700">{r.message}</p>}
            <div className="mt-2 flex gap-3 text-sm">
              {r.lat != null && <a className="text-sky-700 underline" target="_blank" rel="noopener" href={`https://www.google.com/maps?q=${r.lat},${r.lng}`}>Their GPS location</a>}
              {r.status === "OPEN" && <form action={setRequestStatus.bind(null, r.id, "ON_THE_WAY")}><button className="text-amber-700 underline">On the way</button></form>}
              {r.status !== "DONE" && <form action={setRequestStatus.bind(null, r.id, "DONE")}><button className="text-emerald-700 underline">Done</button></form>}
            </div>
          </div>
        ))}
        {reqs.length === 0 && <p className="text-sm text-slate-400">No requests right now.</p>}
      </div>
    </div>
  );
}
