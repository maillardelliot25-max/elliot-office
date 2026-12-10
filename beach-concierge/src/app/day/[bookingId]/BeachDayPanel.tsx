"use client";

import { useEffect, useState } from "react";
import type { ParsedZone } from "@/lib/parse";
import { TT_EMERGENCY, VENDOR_CATEGORIES } from "@/lib/places";

type Bounds = { n: number; s: number; e: number; w: number };
type V = { id: string; name: string; category: string; mapX: number | null; mapY: number | null };

function getPos(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => res(null),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  });
}

export function BeachDayPanel(props: {
  bookingId: string; mapWidth: number; mapHeight: number; mapImageUrl: string | null;
  zones: ParsedZone[]; myZoneId: string; myParkingId?: string | null; bounds: Bounds | null; vendors: V[];
}) {
  const { mapWidth: W, mapHeight: H, bounds } = props;
  const [me, setMe] = useState<{ x: number; y: number } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [sosOpen, setSosOpen] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!bounds || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const x = ((p.coords.longitude - bounds.w) / (bounds.e - bounds.w)) * W;
        const y = ((bounds.n - p.coords.latitude) / (bounds.n - bounds.s)) * H;
        setMe(x >= -W * 0.2 && x <= W * 1.2 && y >= -H * 0.2 && y <= H * 1.2 ? { x, y } : null);
      },
      () => setMe(null),
      { enableHighAccuracy: true },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [bounds, W, H]);

  async function send(type: "RING" | "SOS", message?: string) {
    setStatus(type === "SOS" ? "Alerting our team…" : "Ringing your runner…");
    const pos = await getPos();
    const r = await fetch("/api/requests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bookingId: props.bookingId, type, message, ...pos }),
    });
    const j = await r.json().catch(() => ({}));
    setStatus(r.ok ? (type === "SOS" ? "Our team has been alerted and is coming. Call emergency services below if needed." : "Your runner is on the way 🏃") : j.error ?? "Couldn't send. Try again.");
    if (r.ok) setNote("");
  }

  const mine = props.zones.find((z) => z.id === props.myZoneId);

  return (
    <div className="mt-5">
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-sky-100">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full">
          {props.mapImageUrl && <image href={props.mapImageUrl} width={W} height={H} preserveAspectRatio="xMidYMid slice" />}
          {props.zones.map((z) => (
            <polygon key={z.id} points={z.polygon.map((p) => p.join(",")).join(" ")}
              className={z.id === props.myZoneId ? "fill-amber-400/90 stroke-amber-800" : z.id === props.myParkingId ? "fill-sky-500/90 stroke-sky-900" : "fill-slate-300/40 stroke-white/60"} strokeWidth={z.id === props.myZoneId ? 3 : 1} />
          ))}
          {mine && <text x={mine.centroidX} y={mine.centroidY - H * 0.04} textAnchor="middle" fontSize={H * 0.035} className="fill-slate-900 font-bold">⭐ Your spot</text>}
          {props.vendors.filter((v) => v.mapX != null && v.mapY != null).map((v) => (
            <text key={v.id} x={v.mapX!} y={v.mapY!} textAnchor="middle" fontSize={H * 0.045}>{VENDOR_CATEGORIES[v.category]?.icon ?? "📍"}</text>
          ))}
          {me && (<g><circle cx={me.x} cy={me.y} r={H * 0.025} className="fill-blue-500/30" /><circle cx={me.x} cy={me.y} r={H * 0.011} className="fill-blue-600 stroke-white" strokeWidth={2} /></g>)}
        </svg>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {bounds ? (me ? "🔵 Blue dot is you." : "Allow location to see yourself on the map.") : "Your spot is highlighted in gold."}
      </p>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="What do you need? (e.g. 2 Carib, 1 bake & shark, more ice)"
          className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
        <div className="mt-2 flex flex-wrap gap-2">
          <button onClick={() => send("RING", note)} className="flex-1 rounded-full bg-emerald-600 px-4 py-3 text-base font-bold text-white">🔔 Ring my runner</button>
          <button onClick={() => setSosOpen(true)} className="rounded-full bg-red-600 px-5 py-3 text-base font-bold text-white">🆘 SOS</button>
        </div>
        {status && <p className="mt-2 text-sm text-slate-700">{status}</p>}
      </div>

      {sosOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={() => setSosOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-red-700">Emergency</h2>
            <p className="mt-1 text-sm text-slate-600">Call now. Lifeguards are on the beach. Tap below to also alert our team with your location.</p>
            <div className="mt-3 grid gap-2">
              {TT_EMERGENCY.map((e) => (
                <a key={e.number} href={`tel:${e.number}`} className="rounded-xl bg-red-600 px-4 py-3 text-center text-lg font-bold text-white">📞 {e.label} {e.number}</a>
              ))}
              <button onClick={() => { send("SOS", note || "SOS button pressed"); setSosOpen(false); }} className="rounded-xl border-2 border-red-600 px-4 py-3 font-bold text-red-700">Alert the beach team</button>
              <button onClick={() => setSosOpen(false)} className="text-sm text-slate-500 underline">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
