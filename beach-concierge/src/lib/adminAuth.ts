// Admin auth: one owner account, credentials kept in env vars (never in code).
//   ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_SESSION_SECRET
// Session = signed cookie "<expiryMs>.<hmac>", verified with Web Crypto so the
// same code runs in proxy.ts and in server actions.

export const ADMIN_COOKIE = "bc_admin";
const SESSION_MS = 1000 * 60 * 60 * 12; // 12h

const enc = new TextEncoder();

function secret(): string {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("ADMIN_SESSION_SECRET is not set (16+ chars)");
  return s;
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Buffer.from(sig).toString("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < Math.max(ab.length, bb.length); i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

export function checkCredentials(username: string, password: string): boolean {
  const u = process.env.ADMIN_USERNAME;
  const p = process.env.ADMIN_PASSWORD;
  if (!u || !p) return false;
  // Evaluate both so timing doesn't reveal which one was wrong.
  const okU = safeEqual(username, u);
  const okP = safeEqual(password, p);
  return okU && okP;
}

export async function createSessionToken(): Promise<{ token: string; maxAge: number }> {
  const exp = String(Date.now() + SESSION_MS);
  return { token: `${exp}.${await hmac(exp)}`, maxAge: SESSION_MS / 1000 };
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  try {
    return safeEqual(sig, await hmac(exp));
  } catch {
    return false;
  }
}

/** Call at the top of every admin server action. Throws if not signed in. */
export async function requireAdmin(): Promise<void> {
  const { cookies } = await import("next/headers");
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!(await verifySessionToken(token))) throw new Error("Not authorised");
}
