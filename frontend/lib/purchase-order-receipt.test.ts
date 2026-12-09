import assert from "node:assert/strict";
import test from "node:test";
import {
  createPurchaseOrderReceiptPdf,
} from "./purchase-order-receipt";

const completedOrder = {
  id: "internal-po-uuid",
  po_number: "PO-20261110-001",
  status: "COMPLETED" as const,
  currency_code: "USD",
  total_amount: "1000.0000",
  order_date: "2026-11-09T00:00:00.000Z",
  approved_at: "2026-11-09T14:00:00.000Z",
  completion_date: "2026-11-10T01:03:00.000Z",
  company: {
    display_name: "Aqui",
    legal_name: "Aqui Incorporated",
    address: "1 Main Street",
    contact_email: "purchasing@example.test",
  },
  supplier: {
    supplier_code: "SUP-001",
    company: {
      display_name: "Supplier Co",
      address: "2 Supplier Road",
    },
  },
  items: [
    {
      line_no: 1,
      description: "Laptop",
      quantity: "2",
      unit_of_measure: "EA",
      unit_price: "250.0000",
      total_price: "500.0000",
    },
  ],
  approval_actions: [
    {
      action: "APPROVED",
      actor_name: "Ari Reviewer",
      acted_at: "2026-11-09T14:00:00.000Z",
    },
  ],
};

test("builds a completed PO receipt with business and transaction details", () => {
  const pdf = createPurchaseOrderReceiptPdf(completedOrder);

  assert.ok(pdf);
  const contents = new TextDecoder().decode(pdf.output("arraybuffer"));
  assert.ok(contents.includes("Completed Purchase Order Receipt"));
  assert.ok(contents.includes("PO-20261110-001"));
  assert.ok(contents.includes("Aqui Incorporated"));
  assert.ok(contents.includes("Supplier Co"));
  assert.ok(contents.includes("Laptop"));
  assert.ok(contents.includes("250 USD"));
  assert.ok(contents.includes("500 USD"));
  assert.ok(contents.includes("1,000 USD"));
  assert.ok(contents.includes("Ari Reviewer"));
  assert.ok(!contents.includes("internal-po-uuid"));
});

test("does not create a completed receipt for an incomplete PO", () => {
  const pdf = createPurchaseOrderReceiptPdf({
    ...completedOrder,
    status: "ORDERED",
  });

  assert.equal(pdf, null);
});