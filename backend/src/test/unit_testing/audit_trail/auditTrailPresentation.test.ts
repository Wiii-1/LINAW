import { describe, expect, it } from "vitest";
import { presentAuditSnapshot } from "../../../modules/audit_trail/auditTrailPresentation.js";

describe("presentAuditSnapshot", () => {
  it("removes internal identifiers while retaining readable nested transaction data", () => {
    const original = {
      purchase_order_id: "9a4032f3-0ecb-4eac-bb3e-f3ef8a9bd642",
      po_number: "PO-20261110-001",
      currency_code: "PHP",
      final_amount: 21313,
      company: {
        id: "97f87690-9f45-4d54-9aec-2025c3f7cb7e",
        name: "Aqui",
      },
      items: [
        {
          description: "Laptop",
          quantity: 2,
          price: 250,
          total_price: 500,
        },
      ],
      receipt: null,
    };
    const originalJson = JSON.stringify(original);

    const presented = presentAuditSnapshot(original);

    expect(presented).toEqual({
      "Purchase order number": "PO-20261110-001",
      Currency: "PHP",
      "Total amount": 21313,
      Company: { Name: "Aqui" },
      Items: [
        {
          Description: "Laptop",
          Quantity: 2,
          "Unit price": 250,
          "Line total": 500,
        },
      ],
      Receipt: null,
    });
    expect(JSON.stringify(original)).toBe(originalJson);
  });

  it("handles null values and missing relationships without throwing", () => {
    expect(presentAuditSnapshot(null)).toBeNull();
    expect(
      presentAuditSnapshot({
        company: null,
        receipt: { received_by: "8d651620-8020-4da3-9bb5-4d47a75c3d3a" },
      }),
    ).toEqual({ Company: null, Receipt: {} });
  });
});