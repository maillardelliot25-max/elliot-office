"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";
import { MODELS, coerceRow, isModelKey, type ModelKey } from "@/lib/adminModels";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function delegate(model: ModelKey): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (prisma as any)[MODELS[model].delegate];
}

function formToObject(formData: FormData) {
  const obj: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (!k.startsWith("$")) obj[k] = String(v);
  return obj;
}

function back(model: string, msg?: string, err?: string): never {
  const q = new URLSearchParams({ model });
  if (msg) q.set("msg", msg);
  if (err) q.set("err", err);
  revalidatePath("/", "layout");
  redirect(`/admin/data?${q}`);
}

export async function saveRow(formData: FormData) {
  await requireAdmin();
  const model = String(formData.get("$model"));
  const id = String(formData.get("$id") || "");
  if (!isModelKey(model)) back("beach", undefined, "Unknown table");
  let data: Record<string, unknown>;
  try {
    data = coerceRow(model, formToObject(formData));
  } catch (e) {
    back(model, undefined, (e as Error).message);
  }
  try {
    if (id) await delegate(model).update({ where: { id }, data });
    else await delegate(model).create({ data });
  } catch (e) {
    back(model, undefined, `Save failed: ${(e as Error).message.split("\n").pop()}`);
  }
  back(model, id ? "Saved" : "Added");
}

export async function deleteRow(formData: FormData) {
  await requireAdmin();
  const model = String(formData.get("$model"));
  const id = String(formData.get("$id"));
  if (!isModelKey(model)) back("beach", undefined, "Unknown table");
  try {
    await delegate(model).delete({ where: { id } });
  } catch {
    back(model, undefined, "Can't delete: other records still point to this one (e.g. bookings). Delete or move those first.");
  }
  back(model, "Deleted");
}
