import Link from "next/link";
import { getSite } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Home() {
  const site = await getSite();
  const STEPS = [
    { title: site.step1Title, body: site.step1Body },
    { title: site.step2Title, body: site.step2Body },
    { title: site.step3Title, body: site.step3Body },
  ];
  return (
    <div className="flex flex-1 flex-col">
      <section className="px-4 py-20 text-center text-white sm:px-6" style={{ background: "linear-gradient(180deg, var(--brand), color-mix(in srgb, var(--brand) 80%, white))" }}>
        <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
          {site.heroTitle}
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-white/90">
          {site.heroText}
        </p>
        <Link
          href="/beaches"
          className="mt-8 inline-block rounded-full bg-white px-8 py-3 font-semibold shadow transition hover:opacity-90"
          style={{ color: "var(--brand)" }}
        >
          {site.ctaText}
        </Link>
      </section>

      <section className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 px-4 py-16 sm:grid-cols-3 sm:px-6">
        {STEPS.map((step, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: "var(--brand)" }}>
              {i + 1}
            </div>
            <h2 className="font-semibold text-slate-900">{step.title}</h2>
            <p className="mt-2 text-sm text-slate-600">{step.body}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto w-full max-w-5xl px-4 pb-20 sm:px-6">
        <div className="rounded-xl bg-amber-50 p-6 text-sm text-amber-900">
          <strong>A note on drinks:</strong> {site.drinksNote}
        </div>
      </section>
    </div>
  );
}
