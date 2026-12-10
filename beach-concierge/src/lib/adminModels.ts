// Field config for the universal admin data editor (/admin/data).
// Every table in the app is listed here so the owner can add/edit/delete any row.

export type FieldType = "string" | "text" | "int" | "float" | "bool" | "enum" | "ref";

export type FieldDef = {
  name: string;
  type: FieldType;
  required?: boolean;
  options?: string[]; // enum values
  ref?: string; // for "ref" fields: which table (MODELS key) the id points to
};

export type ModelDef = {
  label: string;
  delegate: string; // prisma client property
  display: string[]; // columns shown in the list
  orderBy: Record<string, "asc" | "desc">;
  fields: FieldDef[];
};

export const MODELS = {
  beach: {
    label: "Beaches",
    delegate: "beach",
    display: ["name", "region", "slug", "isActive"],
    orderBy: { name: "asc" },
    fields: [
      { name: "name", type: "string", required: true },
      { name: "slug", type: "string", required: true },
      { name: "region", type: "string", required: true },
      { name: "description", type: "text" },
      { name: "parkingInfo", type: "text" },
      { name: "vendorInfo", type: "text" },
      { name: "mapImageUrl", type: "string" },
      { name: "mapWidth", type: "int", required: true },
      { name: "mapHeight", type: "int", required: true },
      { name: "lat", type: "float" },
      { name: "lng", type: "float" },
      { name: "boundsNorth", type: "float" },
      { name: "boundsSouth", type: "float" },
      { name: "boundsEast", type: "float" },
      { name: "boundsWest", type: "float" },
      { name: "isActive", type: "bool" },
    ],
  },
  zone: {
    label: "Zones",
    delegate: "zone",
    display: ["label", "beachId", "section", "capacity", "isBookable"],
    orderBy: { label: "asc" },
    fields: [
      { name: "beachId", type: "ref", ref: "beach", required: true },
      { name: "label", type: "string", required: true },
      { name: "section", type: "enum", options: ["FAR_LEFT", "MID_LEFT", "CENTER", "MID_RIGHT", "FAR_RIGHT"], required: true },
      { name: "amenities", type: "text", required: true },
      { name: "polygon", type: "text", required: true },
      { name: "centroidX", type: "float", required: true },
      { name: "centroidY", type: "float", required: true },
      { name: "capacity", type: "int", required: true },
      { name: "kind", type: "enum", options: ["SAND", "PARKING"], required: true },
      { name: "isBookable", type: "bool" },
    ],
  },
  package: {
    label: "Packages",
    delegate: "package",
    display: ["name", "beachId", "pricingModel", "price", "isActive"],
    orderBy: { sortOrder: "asc" },
    fields: [
      { name: "beachId", type: "ref", ref: "beach", required: true },
      { name: "name", type: "string", required: true },
      { name: "description", type: "text" },
      { name: "pricingModel", type: "enum", options: ["FLAT", "PER_PERSON"], required: true },
      { name: "price", type: "float", required: true },
      { name: "includes", type: "text", required: true },
      { name: "isActive", type: "bool" },
      { name: "sortOrder", type: "int", required: true },
    ],
  },
  addOn: {
    label: "Add-ons",
    delegate: "addOn",
    display: ["name", "beachId", "category", "price", "isActive"],
    orderBy: { sortOrder: "asc" },
    fields: [
      { name: "beachId", type: "ref", ref: "beach", required: true },
      { name: "category", type: "enum", options: ["FOOD", "DRINK_RELAY", "EXTRAS"], required: true },
      { name: "name", type: "string", required: true },
      { name: "description", type: "text" },
      { name: "price", type: "float", required: true },
      { name: "unit", type: "string", required: true },
      { name: "isActive", type: "bool" },
      { name: "sortOrder", type: "int", required: true },
    ],
  },
  vendor: {
    label: "Vendors",
    delegate: "vendor",
    display: ["name", "category", "beachId", "contact", "isPublic"],
    orderBy: { name: "asc" },
    fields: [
      { name: "beachId", type: "ref", ref: "beach", required: true },
      { name: "name", type: "string", required: true },
      { name: "category", type: "enum", options: ["BAR", "FAST_FOOD", "RESTAURANT", "LOCAL_VENDOR", "ICE_CREAM", "OTHER"], required: true },
      { name: "role", type: "string", required: true },
      { name: "supplies", type: "text", required: true },
      { name: "menu", type: "text", required: true },
      { name: "hours", type: "string" },
      { name: "contact", type: "string" },
      { name: "mapX", type: "float" },
      { name: "mapY", type: "float" },
      { name: "isPublic", type: "bool" },
    ],
  },
  booking: {
    label: "Bookings",
    delegate: "booking",
    display: ["date", "clientName", "clientPhone", "status", "paymentStatus", "totalPrice"],
    orderBy: { date: "desc" },
    fields: [
      { name: "beachId", type: "ref", ref: "beach", required: true },
      { name: "zoneId", type: "ref", ref: "zone", required: true },
      { name: "parkingZoneId", type: "ref", ref: "zone" },
      { name: "packageId", type: "ref", ref: "package", required: true },
      { name: "date", type: "string", required: true },
      { name: "timeWindow", type: "string", required: true },
      { name: "clientName", type: "string", required: true },
      { name: "clientPhone", type: "string", required: true },
      { name: "clientEmail", type: "string" },
      { name: "partySize", type: "int", required: true },
      { name: "status", type: "enum", options: ["PENDING", "CONFIRMED", "CANCELLED", "COMPLETED"], required: true },
      { name: "paymentStatus", type: "enum", options: ["UNPAID", "DEPOSIT_PAID", "PAID", "REFUNDED"], required: true },
      { name: "paymentMethod", type: "string" },
      { name: "paymentRef", type: "string" },
      { name: "totalPrice", type: "float", required: true },
      { name: "depositAmount", type: "float", required: true },
      { name: "amountPaid", type: "float", required: true },
      { name: "setupComplete", type: "bool" },
      { name: "foodDelivered", type: "bool" },
      { name: "notes", type: "text" },
    ],
  },
  bookingAddOn: {
    label: "Booking line items",
    delegate: "bookingAddOn",
    display: ["bookingId", "addOnId", "quantity", "unitPrice"],
    orderBy: { id: "asc" },
    fields: [
      { name: "bookingId", type: "ref", ref: "booking", required: true },
      { name: "addOnId", type: "ref", ref: "addOn", required: true },
      { name: "quantity", type: "int", required: true },
      { name: "unitPrice", type: "float", required: true },
    ],
  },
  serviceRequest: {
    label: "Customer requests",
    delegate: "serviceRequest",
    display: ["createdAt", "type", "message", "status"],
    orderBy: { createdAt: "desc" },
    fields: [
      { name: "bookingId", type: "ref", ref: "booking", required: true },
      { name: "beachId", type: "ref", ref: "beach", required: true },
      { name: "type", type: "enum", options: ["RING", "ORDER", "SOS"], required: true },
      { name: "message", type: "text" },
      { name: "status", type: "enum", options: ["OPEN", "ON_THE_WAY", "DONE"], required: true },
    ],
  },
} satisfies Record<string, ModelDef>;

export type ModelKey = keyof typeof MODELS;

export function isModelKey(k: string): k is ModelKey {
  return Object.prototype.hasOwnProperty.call(MODELS, k);
}

/** Turn raw string inputs into typed values for Prisma. Throws on bad input. */
export function coerceRow(model: ModelKey, input: Record<string, unknown>, partial = false) {
  const out: Record<string, unknown> = {};
  for (const f of MODELS[model].fields as FieldDef[]) {
    if (!(f.name in input)) {
      if (f.type === "bool" && !partial) out[f.name] = false;
      continue;
    }
    const raw = input[f.name];
    const s = raw == null ? "" : String(raw).trim();
    if (f.type === "bool") { out[f.name] = raw === true || s === "true" || s === "on"; continue; }
    if (s === "") {
      if (f.required) throw new Error(`${f.name} is required`);
      out[f.name] = null;
      continue;
    }
    switch (f.type) {
      case "int": {
        const n = Number(s);
        if (!Number.isInteger(n)) throw new Error(`${f.name} must be a whole number`);
        out[f.name] = n; break;
      }
      case "float": {
        const n = Number(s);
        if (!Number.isFinite(n)) throw new Error(`${f.name} must be a number`);
        out[f.name] = n; break;
      }
      case "enum":
        if (!f.options?.includes(s)) throw new Error(`${f.name} must be one of ${f.options?.join(", ")}`);
        out[f.name] = s; break;
      default:
        out[f.name] = s;
    }
  }
  return out;
}
