import { login } from "./actions";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16">
      <h1 className="text-2xl font-bold text-slate-900">Admin sign in</h1>
      <p className="mt-1 text-sm text-slate-500">Owner access to bookings, beaches and settings.</p>
      {error && (
        <p className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error === "locked" ? "Too many attempts. Try again in 15 minutes." : "Wrong username or password."}
        </p>
      )}
      <form action={login} className="mt-6 flex flex-col gap-3">
        <input type="hidden" name="next" value={next || "/admin"} />
        <label className="flex flex-col gap-1 text-sm text-slate-600">
          Username
          <input name="username" autoComplete="username" required className="rounded border border-slate-300 px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-600">
          Password
          <input name="password" type="password" autoComplete="current-password" required className="rounded border border-slate-300 px-3 py-2" />
        </label>
        <button className="mt-2 rounded-full bg-sky-600 px-4 py-2 font-semibold text-white">Sign in</button>
      </form>
    </div>
  );
}
