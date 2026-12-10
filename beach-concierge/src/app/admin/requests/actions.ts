"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";

export async function setRequestStatus(id: string, status: "OPEN" | "ON_THE_WAY" | "DONE") {
  await requireAdmin();
  await prisma.serviceRequest.update({ where: { id }, data: { status } });
  revalidatePath("/admin/requests");
}
