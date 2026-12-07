import { beforeEach, describe, expect, it, vi } from "vitest";
import { PurchaseOrderManagementService } from "../../../modules/purchase_order_management/purchaseOrderManagementService.js";

const repository = {
  findRfqById: vi.fn(),
  getQuotationList: vi.fn(),
  getQuotation: vi.fn(),
  getAllQuotations: vi.fn(),
  countQuotations: vi.fn(),
  markQuotationRead: vi.fn(),
};
const service = new PurchaseOrderManagementService(
  repository as never,
  { publish: vi.fn() } as never,
);

beforeEach(() => {
  vi.clearAllMocks();
  repository.findRfqById.mockResolvedValue({ id: "rfq-id" });
  repository.getQuotationList.mockResolvedValue([]);
  repository.getQuotation.mockResolvedValue(null);
  repository.getAllQuotations.mockResolvedValue([]);
  repository.countQuotations.mockResolvedValue(0);
  repository.markQuotationRead.mockResolvedValue({
    read_at: new Date("2026-12-07T10:00:00.000Z"),
  });
});

const buyerContext = {
  user_id: "buyer-user-id",
  tenant_id: "buyer-tenant-id",
  company_id: "buyer-company-id",
  params: { rfqId: "rfq-id", quotationId: "quotation-id" },
};

describe("PurchaseOrderManagementService quotation read status", () => {
  it("maps unread and read quotations to a user-specific response and sorts unread first", async () => {
    repository.getQuotationList.mockResolvedValue([
      {
        id: "read-newer",
        created_at: new Date("2026-12-06T00:00:00Z"),
        quotation_reads: [{ read_at: new Date("2026-12-07T08:00:00Z") }],
      },
      {
        id: "unread-older",
        created_at: new Date("2026-12-05T00:00:00Z"),
        quotation_reads: [],
      },
      {
        id: "unread-newer",
        created_at: new Date("2026-12-06T12:00:00Z"),
        quotation_reads: [],
      },
    ]);

    const result = await service.getQuotationList(buyerContext);

    expect(result.map((quotation) => [quotation.id, quotation.is_read])).toEqual([
      ["unread-newer", false],
      ["unread-older", false],
      ["read-newer", true],
    ]);
    expect(result[2]?.read_at).toEqual(new Date("2026-12-07T08:00:00Z"));
    expect(result[0]).not.toHaveProperty("quotation_reads");
    expect(repository.getQuotationList).toHaveBeenCalledWith({
      tenant_id: "buyer-tenant-id",
      company_id: "buyer-company-id",
      rfq_id: "rfq-id",
      user_id: "buyer-user-id",
    });
    expect(repository.markQuotationRead).not.toHaveBeenCalled();
  });

  it("returns detail read status for the authenticated buyer only", async () => {
    repository.getQuotation.mockResolvedValue({
      id: "quotation-id",
      created_at: new Date("2026-12-06T12:00:00Z"),
      quotation_reads: [],
    });

    const result = await service.getQuotation(buyerContext);

    expect(result).toEqual(
      expect.objectContaining({ is_read: false, read_at: null }),
    );
    expect(repository.getQuotation).toHaveBeenCalledWith({
      tenant_id: "buyer-tenant-id",
      company_id: "buyer-company-id",
      rfq_id: "rfq-id",
      quotation_id: "quotation-id",
      user_id: "buyer-user-id",
    });
  });

  it("marks reads for the authenticated buyer and returns the persisted timestamp", async () => {
    await expect(service.markQuotationRead(buyerContext)).resolves.toEqual({
      is_read: true,
      read_at: new Date("2026-12-07T10:00:00.000Z"),
    });
    expect(repository.markQuotationRead).toHaveBeenCalledWith({
      tenant_id: "buyer-tenant-id",
      company_id: "buyer-company-id",
      rfq_id: "rfq-id",
      quotation_id: "quotation-id",
      user_id: "buyer-user-id",
    });
  });

  it("rejects read requests when the quotation is outside the buyer scope", async () => {
    repository.markQuotationRead.mockResolvedValue(null);

    await expect(service.markQuotationRead(buyerContext)).rejects.toThrow(
      "Quotation does not exist",
    );
  });
});
