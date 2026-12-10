"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteZone, setBeachImage, upsertZone } from "./actions";

const SECTIONS = ["FAR_LEFT", "MID_LEFT", "CENTER", "MID_RIGHT", "FAR_RIGHT"];
const AMENITIES = ["SHADED", "NEAR_VENDOR_ROW", "NEAR_WATER", "NEAR_PARKING", "NEAR_BATHROOM"];

type Rect = { x: number; y: number; w: number; h: number };
export type EditorZone = {
  id?: string;
  label: string;
  section: string;
  amenities: string[];
  capacity: number;
  isBookable: boolean;
  kind?: string;
  rect: Rect;
  polygon?: [number, number][]; // original outline; dropped once the shape is moved/resized
};

function sectionFor(cx: number, width: number) {
  return SECTIONS[Math.min(4, Math.floor((cx / width) * 5))];
}

function nextLabel(zones: EditorZone[]) {
  const nums = zones.map((z) => Number(z.label.replace(/\D/g, ""))).filter(Number.isFinite);
  return `Z-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, "0")}`;
}

async function fileToDataUrl(file: File): Promise<{ url: string; w: number; h: number }> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
  return { url: canvas.toDataURL("image/jpeg", 0.82), w, h };
}

export function ZoneEditor(props: {
  beachId: string;
  mapWidth: number;
  mapHeight: number;
  mapImageUrl: string | null;
  zones: EditorZone[];
}) {
  const router = useRouter();
  const svgRef = useRef<SVGSVGElement>(null);
  const [zones, setZones] = useState<EditorZone[]>(props.zones);
  const [sel, setSel] = useState<number | null>(null);
  const [mode, setMode] = useState<"draw" | "select">("draw");
  const [drag, setDrag] = useState<null | { kind: "new" | "move" | "resize"; sx: number; sy: number; orig?: Rect }>(null);
  const [draft, setDraft] = useState<Rect | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [dirty, setDirty] = useState<Set<number>>(new Set());
  const [pending, start] = useTransition();
  const { mapWidth: W, mapHeight: H } = props;

  function pt(e: React.PointerEvent) {
    const svg = svgRef.current!;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const r = p.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.max(0, Math.min(W, r.x)), y: Math.max(0, Math.min(H, r.y)) };
  }

  function markDirty(i: number) {
    setDirty((d) => new Set(d).add(i));
  }

  function update(i: number, patch: Partial<EditorZone>) {
    setZones((zs) => zs.map((z, j) => (j === i ? { ...z, ...patch } : z)));
    markDirty(i);
  }

  function onDown(e: React.PointerEvent) {
    const p = pt(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    if (mode === "draw") {
      setDrag({ kind: "new", sx: p.x, sy: p.y });
      setDraft({ x: p.x, y: p.y, w: 0, h: 0 });
    }
  }

  function onZoneDown(e: React.PointerEvent, i: number, kind: "move" | "resize") {
    e.stopPropagation();
    setSel(i);
    if (mode !== "select") return;
    const p = pt(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind, sx: p.x, sy: p.y, orig: { ...zones[i].rect } });
  }

  function onMove(e: React.PointerEvent) {
    if (!drag) return;
    const p = pt(e);
    const dx = p.x - drag.sx;
    const dy = p.y - drag.sy;
    if (drag.kind === "new") {
      setDraft({ x: Math.min(drag.sx, p.x), y: Math.min(drag.sy, p.y), w: Math.abs(dx), h: Math.abs(dy) });
    } else if (sel !== null && drag.orig) {
      const o = drag.orig;
      const rect =
        drag.kind === "move"
          ? { x: Math.max(0, Math.min(W - o.w, o.x + dx)), y: Math.max(0, Math.min(H - o.h, o.y + dy)), w: o.w, h: o.h }
          : { x: o.x, y: o.y, w: Math.max(6, o.w + dx), h: Math.max(6, o.h + dy) };
      update(sel, { rect, polygon: undefined });
    }
  }

  function onUp() {
    if (drag?.kind === "new" && draft && draft.w > 6 && draft.h > 6) {
      const z: EditorZone = {
        label: nextLabel(zones),
        section: sectionFor(draft.x + draft.w / 2, W),
        amenities: [],
        capacity: 6,
        isBookable: true,
        rect: draft,
      };
      setZones((zs) => [...zs, z]);
      setSel(zones.length);
      markDirty(zones.length);
    }
    setDrag(null);
    setDraft(null);
  }

  function saveAll() {
    start(async () => {
      const errors: string[] = [];
      const next = [...zones];
      for (const i of dirty) {
        const z = next[i];
        if (!z) continue;
        const res = await upsertZone(props.beachId, z);
        if (res.ok) next[i] = { ...z, id: res.id };
        else errors.push(`${z.label}: ${res.error}`);
      }
      setZones(next);
      setDirty(new Set());
      setMsg(errors.length ? errors.join(" · ") : "All zones saved");
      router.refresh();
    });
  }

  function remove(i: number) {
    const z = zones[i];
    if (!confirm(`Delete zone ${z.label}? This can't be undone.`)) return;
    start(async () => {
      if (z.id) {
        const res = await deleteZone(props.beachId, z.id);
        if (!res.ok) return setMsg(res.error ?? "Delete failed");
      }
      setZones((zs) => zs.filter((_, j) => j !== i));
      setDirty((d) => new Set([...d].filter((j) => j !== i).map((j) => (j > i ? j - 1 : j))));
      setSel(null);
      setMsg(`Deleted ${z.label}`);
    });
  }

  async function onImage(file: File | undefined) {
    if (!file) return;
    if (zones.length && !confirm("Replace the map image? Existing zones stay where they are, so check they still line up.")) return;
    const { url, w, h } = await fileToDataUrl(file);
    start(async () => {
      const res = await setBeachImage(props.beachId, url, w, h);
      setMsg(res.ok ? "Map image saved" : res.error ?? "Upload failed");
      router.refresh();
    });
  }

  const z = sel !== null ? zones[sel] : null;

  return (
    <div className="mt-6 flex flex-col gap-4 lg:flex-row">
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <button onClick={() => setMode("draw")} className={`rounded-full px-3 py-1 ${mode === "draw" ? "bg-sky-600 text-white" : "border border-slate-300"}`}>✏️ Draw</button>
          <button onClick={() => setMode("select")} className={`rounded-full px-3 py-1 ${mode === "select" ? "bg-sky-600 text-white" : "border border-slate-300"}`}>✋ Move / resize</button>
          <label className="cursor-pointer rounded-full border border-slate-300 px-3 py-1">
            🗺️ Upload beach image
            <input type="file" accept="image/*" className="hidden" onChange={(e) => onImage(e.target.files?.[0])} />
          </label>
          <button disabled={pending || dirty.size === 0} onClick={saveAll} className="rounded-full bg-emerald-600 px-3 py-1 font-semibold text-white disabled:opacity-40">
            {pending ? "Saving…" : `Save ${dirty.size || ""} change${dirty.size === 1 ? "" : "s"}`}
          </button>
          <span className="text-slate-500">{zones.length} zones</span>
        </div>
        {msg && <p className="mb-2 rounded bg-slate-100 p-2 text-sm text-slate-700">{msg}</p>}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-none select-none rounded-xl border border-slate-200 bg-sky-100"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
        >
          {props.mapImageUrl ? (
            <image href={props.mapImageUrl} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" />
          ) : (
            <text x={W / 2} y={H / 2} textAnchor="middle" className="fill-slate-500" fontSize={W / 40}>
              Upload this beach&apos;s aerial image to start
            </text>
          )}
          {zones.map((zn, i) => {
            const pts = zn.polygon
              ? zn.polygon.map((p) => p.join(",")).join(" ")
              : `${zn.rect.x},${zn.rect.y} ${zn.rect.x + zn.rect.w},${zn.rect.y} ${zn.rect.x + zn.rect.w},${zn.rect.y + zn.rect.h} ${zn.rect.x},${zn.rect.y + zn.rect.h}`;
            const active = i === sel;
            return (
              <g key={zn.id ?? `new-${i}`}>
                <polygon
                  points={pts}
                  onPointerDown={(e) => onZoneDown(e, i, "move")}
                  className={`${zn.isBookable ? (active ? "fill-amber-400/70" : zn.kind === "PARKING" ? "fill-sky-500/50" : "fill-emerald-400/45") : "fill-slate-400/50"} ${active ? "stroke-amber-700" : "stroke-emerald-800"} cursor-pointer`}
                  strokeWidth={W / 500}
                />
                <text x={zn.rect.x + zn.rect.w / 2} y={zn.rect.y + zn.rect.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.max(8, Math.min(zn.rect.w, zn.rect.h) / 3)} className="pointer-events-none fill-slate-900 font-semibold">
                  {zn.label.replace(/^Z-0*/, "")}
                </text>
                {active && mode === "select" && (
                  <rect
                    x={zn.rect.x + zn.rect.w - W / 120}
                    y={zn.rect.y + zn.rect.h - W / 120}
                    width={W / 60}
                    height={W / 60}
                    className="cursor-se-resize fill-white stroke-amber-700"
                    onPointerDown={(e) => onZoneDown(e, i, "resize")}
                  />
                )}
              </g>
            );
          })}
          {draft && <rect {...{ x: draft.x, y: draft.y, width: draft.w, height: draft.h }} className="fill-sky-400/40 stroke-sky-700" strokeDasharray="6 4" />}
        </svg>
        <p className="mt-2 text-xs text-slate-500">
          Draw mode: drag on the image to add a zone. Move mode: drag a zone to move it, drag the white corner to resize.
          Tap a zone to edit its details.
        </p>
      </div>

      <aside className="w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:w-72">
        {z && sel !== null ? (
          <div className="flex flex-col gap-3 text-sm">
            <h2 className="font-semibold text-slate-900">Zone {z.label}</h2>
            <label className="flex flex-col gap-1 text-xs text-slate-600">Label
              <input value={z.label} onChange={(e) => update(sel, { label: e.target.value })} className="rounded border border-slate-300 px-2 py-1.5 text-sm" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-600">Type
              <select value={z.kind ?? "SAND"} onChange={(e) => update(sel, { kind: e.target.value })} className="rounded border border-slate-300 px-2 py-1.5 text-sm">
                <option value="SAND">Beach spot</option>
                <option value="PARKING">Parking space</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-600">Section of beach
              <select value={z.section} onChange={(e) => update(sel, { section: e.target.value })} className="rounded border border-slate-300 px-2 py-1.5 text-sm">
                {SECTIONS.map((s) => <option key={s} value={s}>{s.replace("_", " ").toLowerCase()}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-600">Capacity (people)
              <input type="number" min={1} value={z.capacity} onChange={(e) => update(sel, { capacity: Number(e.target.value) })} className="rounded border border-slate-300 px-2 py-1.5 text-sm" />
            </label>
            <fieldset className="flex flex-col gap-1 text-xs text-slate-600">
              Amenities
              {AMENITIES.map((a) => (
                <label key={a} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={z.amenities.includes(a)}
                    onChange={(e) => update(sel, { amenities: e.target.checked ? [...z.amenities, a] : z.amenities.filter((x) => x !== a) })}
                  />
                  {a.replaceAll("_", " ").toLowerCase()}
                </label>
              ))}
            </fieldset>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={z.isBookable} onChange={(e) => update(sel, { isBookable: e.target.checked })} />
              Customers can book this zone
            </label>
            <button onClick={() => remove(sel)} className="w-fit text-sm text-red-600 underline">Delete zone</button>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Tap a zone to edit it, or draw a new one.</p>
        )}
      </aside>
    </div>
  );
}
