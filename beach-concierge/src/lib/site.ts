import { prisma } from "@/lib/prisma";

export const SITE_DEFAULTS = {
  brandName: "Beach Day Concierge",
  logoEmoji: "🏖️",
  logoImage: "",
  primary: "#0284c7",
  accent: "#f59e0b",
  pageBg: "#f8fafc",
  heroTitle: "Show up with just a car. We handle the rest of the beach day.",
  heroText: "A claimed zone, chairs, food, and drink orders relayed to the partner bar — all booked online before you leave the house.",
  ctaText: "Book your beach day",
  step1Title: "Pick your spot",
  step1Body: "Choose your beach, date, and an exact zone on our interactive map — filtered by shade, distance to the water, and more.",
  step2Title: "We set up before you arrive",
  step2Body: "Our team is out by 5am with chairs, umbrellas and branding to claim your zone, first-come-first-served etiquette respected.",
  step3Title: "Food and drinks, handled",
  step3Body: "Bake & shark, corn soup and snacks delivered to your zone. Want a drink? We relay your order to the partner bar across the road.",
  drinksNote: "We don't stock or sell alcohol. Any drink order is relayed to and fulfilled by our partner bar across the road, then delivered to your zone by our waitstaff.",
  footerText: "We supply the setup, food, and drink relay — you just bring the car.",
  contactPhone: "",
  metaTitle: "Beach Day Concierge — Trinidad & Tobago",
  metaDescription: "Book a fully set up beach day: claimed zone, chairs, food and drink relay to a partner bar.",
};
export type Site = typeof SITE_DEFAULTS;
export type SiteKey = keyof Site;

export async function getSite(): Promise<Site> {
  try {
    const rows = await prisma.siteSetting.findMany();
    const out = { ...SITE_DEFAULTS };
    for (const r of rows) if (r.key in out) (out as Record<string, string>)[r.key] = r.value;
    return out;
  } catch {
    return { ...SITE_DEFAULTS };
  }
}
