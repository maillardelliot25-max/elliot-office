"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, checkCredentials, createSessionToken } from "@/lib/adminAuth";

// Simple in-memory throttle: 5 failed tries per 15 min per server instance.
const fails: { at: number }[] = [];

export async function login(formData: FormData) {
  const now = Date.now();
  while (fails.length && now - fails[0].at > 15 * 60_000) fails.shift();
  const next = String(formData.get("next") || "/admin");
  const safeNext = next.startsWith("/admin") ? next : "/admin";
  if (fails.length >= 5) redirect(`/admin-login?error=locked&next=${encodeURIComponent(safeNext)}`);

  const ok = checkCredentials(String(formData.get("username") || ""), String(formData.get("password") || ""));
  if (!ok) {
    fails.push({ at: now });
    redirect(`/admin-login?error=1&next=${encodeURIComponent(safeNext)}`);
  }

  const { token, maxAge } = await createSessionToken();
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
  redirect(safeNext);
}

export async function logout() {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect("/admin-login");
}
