const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const internalIdKeyPattern = /(?:^|_)(?:id|uuid|guid)$/i;

const propertyLabels: Record<string, string> = {
  po_number: "Purchase order number",
  currency_code: "Currency",
  final_amount: "Total amount",
  total_amount: "Total amount",
  price: "Unit price",
  unit_price: "Unit price",
  total_price: "Line total",
  approved_by: "Approved by",
  timestamp: "Recorded at",
  receipt_number: "Goods receipt number",
  receipt_date: "Goods receipt date",
};

function normalizedKey(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();
}

function displayKey(key: string) {
  const normalized = normalizedKey(key);
  const knownLabel = propertyLabels[normalized];
  if (knownLabel) return knownLabel;

  return normalized
    .split("_")
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Creates a presentation-only snapshot. The stored JSON object remains intact
 * because its serialized form is used by existing SHA-256 verification.
 */
export function presentAuditSnapshot(snapshot: unknown): unknown {
  if (snapshot instanceof Date) return snapshot.toISOString();
  if (typeof snapshot === "string" && uuidPattern.test(snapshot)) return undefined;
  if (Array.isArray(snapshot)) {
    return snapshot.flatMap((value) => {
      const presentedValue = presentAuditSnapshot(value);
      return presentedValue === undefined ? [] : [presentedValue];
    });
  }
  if (snapshot === null || typeof snapshot !== "object") return snapshot;

  const presentation: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(snapshot)) {
    const keyForMatching = normalizedKey(key);
    if (internalIdKeyPattern.test(keyForMatching)) continue;
    if (typeof value === "string" && uuidPattern.test(value)) continue;

    const presentedValue = presentAuditSnapshot(value);
    if (presentedValue !== undefined) {
      presentation[displayKey(key)] = presentedValue;
    }
  }

  return presentation;
}