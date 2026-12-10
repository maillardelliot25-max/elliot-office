// Directions + vendor helpers shared by customer and admin pages.

export const VENDOR_CATEGORIES: Record<string, { label: string; icon: string }> = {
  BAR: { label: "Bar & drinks", icon: "🍹" },
  FAST_FOOD: { label: "Fast food", icon: "🍔" },
  RESTAURANT: { label: "Restaurant", icon: "🍽️" },
  LOCAL_VENDOR: { label: "Local vendor", icon: "🥥" },
  ICE_CREAM: { label: "Ice cream & treats", icon: "🍦" },
  OTHER: { label: "Other", icon: "📍" },
};

export type MenuItem = { name: string; price?: number; note?: string };

export function parseMenu(raw: string | null | undefined): MenuItem[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter((i) => i && typeof i.name === "string") : [];
  } catch {
    // Allow plain "Item - 25" lines too.
    return String(raw || "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const m = l.match(/^(.*?)[\s\-–:$]+(\d+(?:\.\d+)?)\s*$/);
        return m ? { name: m[1].trim(), price: Number(m[2]) } : { name: l };
      });
  }
}

type Place = { name: string; region?: string | null; lat?: number | null; lng?: number | null };

/** Waze deep link: exact coordinates when known, otherwise a place search. */
export function wazeUrl(p: Place) {
  if (p.lat != null && p.lng != null) return `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`;
  return `https://waze.com/ul?q=${encodeURIComponent(`${p.name}, ${p.region ?? "Trinidad and Tobago"}`)}&navigate=yes`;
}

export function googleMapsUrl(p: Place) {
  const dest = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : `${p.name}, ${p.region ?? "Trinidad and Tobago"}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}

export const TT_EMERGENCY = [
  { label: "Police", number: "999" },
  { label: "Ambulance", number: "811" },
  { label: "Fire", number: "990" },
];
