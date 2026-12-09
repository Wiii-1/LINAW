import { jsPDF } from "jspdf";
import type { PurchaseOrder } from "../app/api/purchase-orders/client";

function displayDate(value?: string | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function displayAmount(value: number | string, currency: string) {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(amount)} ${currency}`
    : `Unavailable ${currency}`;
}

/** Build the receipt only for completed POs; the caller owns the download. */
export function createPurchaseOrderReceiptPdf(
  purchaseOrder: PurchaseOrder,
): jsPDF | null {
  if (purchaseOrder.status !== "COMPLETED") return null;

  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const left = 40;
  const width = pdf.internal.pageSize.getWidth() - left * 2;
  const bottom = pdf.internal.pageSize.getHeight() - 40;
  let y = 44;

  const write = (value: string, fontSize = 9, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(fontSize);
    const lines = pdf.splitTextToSize(value, width);
    for (const line of lines) {
      if (y + fontSize + 4 > bottom) {
        pdf.addPage();
        y = 44;
      }
      pdf.text(line, left, y);
      y += fontSize + 5;
    }
  };

  const company = purchaseOrder.company;
  const supplierCompany = purchaseOrder.supplier?.company;
  const supplierName =
    supplierCompany?.display_name ||
    supplierCompany?.legal_name ||
    purchaseOrder.supplier?.legal_name ||
    purchaseOrder.supplier?.name ||
    "Unavailable";
  const poNumber = purchaseOrder.po_number?.trim() || "PO reference unavailable";

  write("Completed Purchase Order Receipt", 18, true);
  write(`Document reference: ${poNumber}`, 11, true);
  write("Completion record - this document is not proof of payment.");
  write(`Generated: ${new Date().toLocaleString()}`);

  y += 8;
  write("Company", 12, true);
  write(company?.display_name || company?.legal_name || "Unavailable");
  if (
    company?.display_name &&
    company.legal_name &&
    company.display_name !== company.legal_name
  ) {
    write(`Legal name: ${company.legal_name}`);
  }
  if (company?.address) write(`Address: ${company.address}`);
  if (company?.contact_email) write(`Email: ${company.contact_email}`);
  if (company?.contact_phone) write(`Phone: ${company.contact_phone}`);

  y += 8;
  write("Supplier", 12, true);
  write(supplierName);
  if (purchaseOrder.supplier?.supplier_code) {
    write(`Supplier code: ${purchaseOrder.supplier.supplier_code}`);
  }
  if (supplierCompany?.address) write(`Address: ${supplierCompany.address}`);
  if (supplierCompany?.contact_email) {
    write(`Email: ${supplierCompany.contact_email}`);
  }
  if (supplierCompany?.contact_phone) {
    write(`Phone: ${supplierCompany.contact_phone}`);
  }

  y += 8;
  write("Purchase order details", 12, true);
  write(`PO number: ${poNumber}`);
  write(`Status: ${purchaseOrder.status}`);
  write(`Order date: ${displayDate(purchaseOrder.order_date)}`);
  write(`Completed on: ${displayDate(purchaseOrder.completion_date)}`);

  y += 8;
  write("Items", 12, true);
  const items = purchaseOrder.items ?? [];
  if (items.length === 0) write("Item details unavailable.");
  for (const item of items) {
    const lineTotal =
      item.total_price ?? Number(item.quantity) * Number(item.unit_price);
    write(`${item.line_no}. ${item.description}`, 9, true);
    write(
      `Quantity: ${item.quantity} ${item.unit_of_measure}  |  Unit price: ${displayAmount(item.unit_price, purchaseOrder.currency_code)}  |  Line total: ${displayAmount(lineTotal, purchaseOrder.currency_code)}`,
      8,
    );
  }

  y += 8;
  write(
    `Final amount: ${displayAmount(purchaseOrder.total_amount, purchaseOrder.currency_code)}`,
    12,
    true,
  );

  y += 8;
  write("Approval information", 12, true);
  if (purchaseOrder.approved_at) {
    write(`Approved on: ${displayDate(purchaseOrder.approved_at)}`);
  }
  if (purchaseOrder.approval_actions?.length) {
    for (const approval of purchaseOrder.approval_actions) {
      write(
        `${approval.action} by ${approval.actor_name || "Approver unavailable"} - ${displayDate(approval.acted_at)}`,
      );
    }
  } else if (!purchaseOrder.approved_at) {
    write("Approval information unavailable.");
  }

  return pdf;
}

export function downloadPurchaseOrderReceipt(purchaseOrder: PurchaseOrder) {
  const pdf = createPurchaseOrderReceiptPdf(purchaseOrder);
  if (!pdf) return false;

  const filename = purchaseOrder.po_number.replace(/[^a-zA-Z0-9_-]+/g, "-");
  pdf.save(`purchase-order-receipt-${filename || "completed"}.pdf`);
  return true;
}