"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { SITE_DEFAULTS, type SiteKey } from "@/lib/site";

export async function saveSite(formData: FormData) {
  await requireAdmin();
  for (const key of Object.keys(SITE_DEFAULTS) as SiteKey[]) {
    if (key === "logoImage") continue;
    const v = formData.get(key);
    if (typeof v !== "string") continue;
    await prisma.siteSetting.upsert({ where: { key }, update: { value: v.slice(0, 4000) }, create: { key, value: v.slice(0, 4000) } });
  }
  const logo = formData.get("logoFile");
  if (logo && typeof logo !== "string" && logo.size > 0) {
    if (logo.size > 400_000) throw new Error("Logo must be under 400 KB");
    const b64 = Buffer.from(await logo.arrayBuffer()).toString("base64");
    const value = `data:${logo.type || "image/png"};base64,${b64}`;
    await prisma.siteSetting.upsert({ where: { key: "logoImage" }, update: { value }, create: { key: "logoImage", value } });
  }
  if (formData.get("removeLogo") === "on") {
    await prisma.siteSetting.upsert({ where: { key: "logoImage" }, update: { value: "" }, create: { key: "logoImage", value: "" } });
  }
  revalidatePath("/", "layout");
}

export async function resetSite() {
  await requireAdmin();
  await prisma.siteSetting.deleteMany();
  revalidatePath("/", "layout");
}
