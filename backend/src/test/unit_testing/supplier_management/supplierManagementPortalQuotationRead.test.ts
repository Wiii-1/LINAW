import { beforeEach, describe, expect, it, vi } from "vitest";
import { SupplierManagementPortalService } from "../../../modules/supplier_management/supplierManagementPortal/supplierManagementPortalService.js";

const repository = {
  findSupplierByCompany: vi.fn(),
  getQuotations: vi.fn(),
  getQuotation: vi.fn(),
  markQuotationRead: vi.fn(),
};
const service = new SupplierManagementPortalService(
  repository as never,
  { publish: vi.fn() } as never,
);

beforeEach(() => {
  vi.clearAllMocks();
  repository.findSupplierByCompany.mockResolvedValue({
    id: "supplier-id",
    company_id: "supplier-company-id",
    tenant_id: "supplier-tenant-id",
  });
  repository.getQuotations.mockResolvedValue([]);
  repository.getQuotation.mockResolvedValue(null);
  repository.markQuotationRead.mockResolvedValue({
    read_at: new Date("2026-12-07T10:00:00.000Z"),
  });
});

const supplierContext = {
  user_id: "supplier-user-id",
  tenant_id: "supplier-tenant-id",
  company_id: "supplier-company-id",
};

describe("SupplierManagementPortalService quotation read status", () => {
  it("returns only this supplier user's read projection in unread-first order", async () => {
    repository.getQuotations.mockResolvedValue([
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

    const result = await service.getQuotations(supplierContext);

    expect(result.map((quotation) => [quotation.id, quotation.is_read])).toEqual([
      ["unread-newer", false],
      ["unread-older", false],
      ["read-newer", true],
    ]);
    expect(result[0]).not.toHaveProperty("quotation_reads");
    expect(repository.getQuotations).toHaveBeenCalledWith({
      supplier_id: "supplier-id",
      user_id: "supplier-user-id",
    });
    expect(repository.markQuotationRead).not.toHaveBeenCalled();
  });

  it("marks each authenticated supplier user's own state independently", async () => {
    const userAResult = await service.markQuotationRead({
      ...supplierContext,
      quotation_id: "quotation-id",
    });
    const userBResult = await service.markQuotationRead({
      ...supplierContext,
      user_id: "supplier-user-b",
      quotation_id: "quotation-id",
    });

    expect(userAResult.is_read).toBe(true);
    expect(userBResult.is_read).toBe(true);
    expect(repository.markQuotationRead).toHaveBeenNthCalledWith(1, {
      quotation_id: "quotation-id",
      supplier_id: "supplier-id",
      user_id: "supplier-user-id",
    });
    expect(repository.markQuotationRead).toHaveBeenNthCalledWith(2, {
      quotation_id: "quotation-id",
      supplier_id: "supplier-id",
      user_id: "supplier-user-b",
    });
  });

  it("returns detail read status filtered to the authenticated supplier user", async () => {
    repository.getQuotation.mockResolvedValue({
      id: "quotation-id",
      quotation_reads: [],
    });

    const result = await service.getQuotation({
      ...supplierContext,
      quotation_id: "quotation-id",
    });

    expect(result).toEqual(
      expect.objectContaining({ is_read: false, read_at: null }),
    );
    expect(repository.getQuotation).toHaveBeenCalledWith({
      quotation_id: "quotation-id",
      supplier_id: "supplier-id",
      user_id: "supplier-user-id",
    });
  });

  it("rejects an inactive or unrelated supplier company before marking read", async () => {
    repository.findSupplierByCompany.mockResolvedValue(null);

    await expect(
      service.markQuotationRead({
        ...supplierContext,
        quotation_id: "quotation-id",
      }),
    ).rejects.toThrow("The authenticated company is not an active supplier");
    expect(repository.markQuotationRead).not.toHaveBeenCalled();
  });

  it("rejects a quotation not owned by the resolved supplier", async () => {
    repository.markQuotationRead.mockResolvedValue(null);

    await expect(
      service.markQuotationRead({
        ...supplierContext,
        quotation_id: "other-supplier-quotation",
      }),
    ).rejects.toThrow("does not belong to this supplier");
  });
});
