import { getSite, SITE_DEFAULTS, type SiteKey } from "@/lib/site";
import { saveSite, resetSite } from "./actions";
import { ConfirmButton } from "@/components/ConfirmButton";

export const dynamic = "force-dynamic";

const GROUPS: { title: string; fields: { key: SiteKey; label: string; type?: "color" | "long" }[] }[] = [
  { title: "Brand", fields: [
    { key: "brandName", label: "Business name" },
    { key: "logoEmoji", label: "Logo emoji (used when there is no logo picture)" },
    { key: "contactPhone", label: "Contact phone shown in the footer" },
  ] },
  { title: "Colours", fields: [
    { key: "primary", label: "Main colour (header strip, buttons, hero)", type: "color" },
    { key: "accent", label: "Accent colour (highlights)", type: "color" },
    { key: "pageBg", label: "Page background", type: "color" },
  ] },
  { title: "Home page", fields: [
    { key: "heroTitle", label: "Big headline", type: "long" },
    { key: "heroText", label: "Text under the headline", type: "long" },
    { key: "ctaText", label: "Main button text" },
    { key: "step1Title", label: "Step 1 title" }, { key: "step1Body", label: "Step 1 text", type: "long" },
    { key: "step2Title", label: "Step 2 title" }, { key: "step2Body", label: "Step 2 text", type: "long" },
    { key: "step3Title", label: "Step 3 title" }, { key: "step3Body", label: "Step 3 text", type: "long" },
    { key: "drinksNote", label: "Drinks note", type: "long" },
  ] },
  { title: "Footer and search engines", fields: [
    { key: "footerText", label: "Footer line", type: "long" },
    { key: "metaTitle", label: "Browser tab / Google title" },
    { key: "metaDescription", label: "Google description", type: "long" },
  ] },
];

export default async function SitePage() {
  const site = await getSite();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Site look &amp; text</h1>
        <p className="text-sm text-slate-500">Change the logo, colours and every word customers see. Beaches, zones, packages, prices and vendors are edited in their own pages.</p>
      </div>
      <form action={saveSite} className="space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 font-semibold">Logo picture</h2>
          <div className="flex flex-wrap items-center gap-4">
            {site.logoImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={site.logoImage} alt="Current logo" className="h-14 w-auto rounded" />
            ) : (
              <span className="text-4xl">{site.logoEmoji}</span>
            )}
            <input type="file" name="logoFile" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="text-sm" />
            {site.logoImage && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="removeLogo" /> Remove logo picture</label>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">PNG, JPG, SVG or WebP under 400 KB.</p>
        </section>
        {GROUPS.map((g) => (
          <section key={g.title} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 font-semibold">{g.title}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {g.fields.map((f) => (
                <label key={f.key} className={`flex flex-col gap-1 text-sm ${f.type === "long" ? "sm:col-span-2" : ""}`}>
                  <span className="font-medium text-slate-700">{f.label}</span>
                  {f.type === "long" ? (
                    <textarea name={f.key} defaultValue={site[f.key]} rows={2} className="rounded-md border border-slate-300 px-3 py-2" />
                  ) : f.type === "color" ? (
                    <input type="color" name={f.key} defaultValue={site[f.key] || SITE_DEFAULTS[f.key]} className="h-10 w-20 rounded border border-slate-300" />
                  ) : (
                    <input name={f.key} defaultValue={site[f.key]} className="rounded-md border border-slate-300 px-3 py-2" />
                  )}
                </label>
              ))}
            </div>
          </section>
        ))}
        <button className="rounded-full bg-slate-900 px-6 py-3 font-semibold text-white hover:bg-slate-700">Save changes</button>
      </form>
      <form action={resetSite}>
        <ConfirmButton className="text-sm text-red-600 hover:underline" message="Reset the logo, colours and all wording to the original?">Reset everything to the original look</ConfirmButton>
      </form>
    </div>
  );
}
