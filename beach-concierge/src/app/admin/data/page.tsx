import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { MODELS, isModelKey, type FieldDef, type ModelKey } from "@/lib/adminModels";
import { deleteRow, saveRow } from "./actions";
import { ConfirmButton } from "@/components/ConfirmButton";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = prisma as any;

function refLabel(r: Row): string {
  return r.name ?? r.label ?? r.clientName ?? r.id;
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  const s = String(v);
  return s.length > 40 ? s.slice(0, 40) + "…" : s;
}

function Field({ f, value, refs }: { f: FieldDef; value: unknown; refs: Record<string, Row[]> }) {
  const cls = "rounded border border-slate-300 px-2 py-1.5 text-sm";
  const v = value == null ? "" : String(value);
  let input;
  if (f.type === "bool") {
    input = <input type="checkbox" name={f.name} defaultChecked={value === true} className="h-4 w-4" />;
  } else if (f.type === "enum") {
    input = (
      <select name={f.name} defaultValue={v} className={cls}>
        {f.options!.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  } else if (f.type === "ref") {
    input = (
      <select name={f.name} defaultValue={v} className={cls} required={f.required}>
        <option value="">— choose —</option>
        {(refs[f.ref!] ?? []).map((r) => <option key={r.id} value={r.id}>{refLabel(r)}</option>)}
      </select>
    );
  } else if (f.type === "text") {
    input = <textarea name={f.name} defaultValue={v} rows={2} className={cls} />;
  } else {
    input = (
      <input
        name={f.name}
        defaultValue={v}
        type={f.type === "int" || f.type === "float" ? "number" : "text"}
        step={f.type === "float" ? "any" : undefined}
        required={f.required}
        className={cls}
      />
    );
  }
  return (
    <label className={`flex flex-col gap-1 text-xs text-slate-600 ${f.type === "text" ? "sm:col-span-2" : ""}`}>
      {f.name}{f.required ? " *" : ""}
      {input}
    </label>
  );
}

function RowForm({ model, row, refs, submit }: { model: ModelKey; row?: Row; refs: Record<string, Row[]>; submit: string }) {
  return (
    <form action={saveRow} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <input type="hidden" name="$model" value={model} />
      <input type="hidden" name="$id" value={row?.id ?? ""} />
      {(MODELS[model].fields as FieldDef[]).map((f) => (
        <Field key={f.name} f={f} value={row?.[f.name]} refs={refs} />
      ))}
      <button className="mt-1 w-fit rounded-full bg-sky-600 px-4 py-1.5 text-sm font-semibold text-white">{submit}</button>
    </form>
  );
}

export default async function DataAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ model?: string; msg?: string; err?: string; edit?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const model: ModelKey = sp.model && isModelKey(sp.model) ? sp.model : "beach";
  const def = MODELS[model];

  const rows: Row[] = await db[def.delegate].findMany({ orderBy: def.orderBy, take: 500 });
  const q = (sp.q ?? "").toLowerCase();
  const shown = q ? rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q)) : rows;

  const refModels = new Set((def.fields as FieldDef[]).filter((f) => f.ref).map((f) => f.ref!));
  const refs: Record<string, Row[]> = {};
  for (const m of refModels) if (isModelKey(m)) refs[m] = await db[MODELS[m].delegate].findMany({ take: 2000 });
  const lookup = (m: string, id: string) => refs[m]?.find((r) => r.id === id);

  const editing = sp.edit ? rows.find((r) => r.id === sp.edit) : undefined;

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">All data</h1>
      <p className="mt-1 text-sm text-slate-500">Add, edit or delete anything in the app.</p>

      <div className="mt-4 flex flex-wrap gap-1">
        {(Object.keys(MODELS) as ModelKey[]).map((k) => (
          <Link
            key={k}
            href={`/admin/data?model=${k}`}
            className={`rounded-full px-3 py-1 text-sm ${k === model ? "bg-slate-900 text-white" : "bg-white text-slate-600 border border-slate-200"}`}
          >
            {MODELS[k].label}
          </Link>
        ))}
      </div>

      {sp.msg && <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-700">{sp.msg}</p>}
      {sp.err && <p className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{sp.err}</p>}

      {editing && (
        <div className="mt-6 rounded-xl border border-sky-300 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Edit {refLabel(editing)}</h2>
            <Link href={`/admin/data?model=${model}`} className="text-sm text-slate-500 underline">Close</Link>
          </div>
          <RowForm model={model} row={editing} refs={refs} submit="Save changes" />
        </div>
      )}

      <form className="mt-6 flex gap-2">
        <input type="hidden" name="model" value={model} />
        <input name="q" defaultValue={sp.q} placeholder={`Search ${def.label.toLowerCase()}…`} className="flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm" />
        <button className="rounded-full border border-slate-300 px-3 text-sm">Search</button>
      </form>

      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              {(def.display as string[]).map((c) => <th key={c} className="px-3 py-2">{c}</th>)}
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-t border-slate-100">
                {(def.display as string[]).map((c) => {
                  const f = (def.fields as FieldDef[]).find((x) => x.name === c);
                  const v = f?.ref ? refLabel(lookup(f.ref, r[c]) ?? { id: r[c] }) : r[c];
                  return <td key={c} className="px-3 py-2">{fmt(v)}</td>;
                })}
                <td className="flex gap-3 px-3 py-2 whitespace-nowrap">
                  <Link href={`/admin/data?model=${model}&edit=${r.id}`} className="text-sky-700 underline">Edit</Link>
                  <form action={deleteRow}>
                    <input type="hidden" name="$model" value={model} />
                    <input type="hidden" name="$id" value={r.id} />
                    <ConfirmButton message={`Delete ${refLabel(r)}? This can't be undone.`} className="text-red-600 underline">Delete</ConfirmButton>
                  </form>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={def.display.length + 1} className="px-3 py-6 text-center text-slate-400">Nothing here yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <details className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-semibold text-slate-900">+ Add to {def.label}</summary>
        <div className="mt-3"><RowForm model={model} refs={refs} submit="Add" /></div>
      </details>
    </div>
  );
}
