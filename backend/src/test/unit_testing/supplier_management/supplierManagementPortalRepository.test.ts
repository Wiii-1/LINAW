import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    $transaction: vi.fn(),
    supplier: { findFirst: vi.fn() },
    supplierQuotation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    supplierQuotationRead: { upsert: vi.fn() },
  },
}));

vi.mock("../../../config/database.js", () => ({ prisma: prismaMock }));

import { SupplierManagementPortalRepository } from "../../../modules/supplier_management/supplierManagementPortal/supplierManagementPortalRepository.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SupplierManagementPortalRepository.submitQuotation", () => {
  it("allocates a date-scoped human-readable quotation number", async () => {
    const quotationCreate = vi.fn().mockImplementation(async ({ data }) => ({
      ...data,
      id: "quotation-id",
    }));
    const tx = {
      $executeRaw: vi.fn(),
      rFQ: {
        findFirst: vi.fn().mockResolvedValue({
          id: "rfq-id",
          tenant_id: "tenant-id",
          company_id: "company-id",
          closing_date: new Date("2099-11-10T00:00:00.000Z"),
          items: [{ id: "rfq-item-id" }],
        }),
      },
      supplierQuotation: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([
          { quotation_number: "QUO-20261110-001" },
          { quotation_number: "QUO-20261110-1000" },
          { quotation_number: "legacy-quotation-uuid-20261110-1" },
        ]),
        create: quotationCreate,
      },
    };
    prismaMock.$transaction.mockImplementation(async (callback) => callback(tx));

    const result = await new SupplierManagementPortalRepository().submitQuotation({
      tenant_id: "tenant-id",
      company_id: "company-id",
      supplier_id: "supplier-id",
      rfq_id: "rfq-id",
      currency_code: "USD",
      total_amount: "100.00",
      submitted_at: new Date("2026-11-10T02:00:00.000Z"),
      valid_until: null,
      items: [
        {
          tenant_id: "tenant-id",
          company_id: "company-id",
          rfq_item_id: "rfq-item-id",
          line_no: 1,
          quoted_quantity: "1.0000",
          unit_price: "100.00",
          total_price: "100.00",
          remarks: "",
        },
      ],
    });

    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(result?.quotation_number).toBe("QUO-20261110-1001");
  });
});

describe("SupplierManagementPortalRepository quotation read state", () => {
  it("loads only the authenticated supplier user's read projection", async () => {
    prismaMock.supplierQuotation.findMany.mockResolvedValue([]);

    await new SupplierManagementPortalRepository().getQuotations({
      supplier_id: "supplier-id",
      user_id: "supplier-user-id",
    });

    expect(prismaMock.supplierQuotation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { supplier_id: "supplier-id" },
        include: expect.objectContaining({
          quotation_reads: {
            where: { user_id: "supplier-user-id" },
            select: { read_at: true },
            take: 1,
          },
        }),
      }),
    );
  });

  it("loads only the authenticated supplier user's read state on detail", async () => {
    prismaMock.supplierQuotation.findFirst.mockResolvedValue(null);

    await new SupplierManagementPortalRepository().getQuotation({
      quotation_id: "quote-id",
      supplier_id: "supplier-id",
      user_id: "supplier-user-id",
    });

    expect(prismaMock.supplierQuotation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "quote-id", supplier_id: "supplier-id" },
        include: expect.objectContaining({
          quotation_reads: {
            where: { user_id: "supplier-user-id" },
            select: { read_at: true },
            take: 1,
          },
        }),
      }),
    );
  });

  it("preserves the first timestamp on repeated marks and isolates users", async () => {
    const readAt = new Date("2026-12-07T10:00:00.000Z");
    prismaMock.supplierQuotation.findFirst.mockResolvedValue({ id: "quote-id" });
    prismaMock.supplierQuotationRead.upsert.mockResolvedValue({ read_at: readAt });
    const repository = new SupplierManagementPortalRepository();
    const baseInput = {
      quotation_id: "quote-id",
      supplier_id: "supplier-id",
    };

    const first = await repository.markQuotationRead({
      ...baseInput,
      user_id: "supplier-user-a",
    });
    const repeated = await repository.markQuotationRead({
      ...baseInput,
      user_id: "supplier-user-a",
    });
    await repository.markQuotationRead({
      ...baseInput,
      user_id: "supplier-user-b",
    });

    expect(first?.read_at).toBe(readAt);
    expect(repeated?.read_at).toBe(readAt);
    expect(prismaMock.supplierQuotationRead.upsert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          supplier_quotation_id_user_id: {
            supplier_quotation_id: "quote-id",
            user_id: "supplier-user-a",
          },
        },
        update: {},
      }),
    );
    expect(prismaMock.supplierQuotationRead.upsert).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        where: {
          supplier_quotation_id_user_id: {
            supplier_quotation_id: "quote-id",
            user_id: "supplier-user-b",
          },
        },
      }),
    );
  });

  it("does not mark quotations owned by another supplier", async () => {
    prismaMock.supplierQuotation.findFirst.mockResolvedValue(null);

    const result = await new SupplierManagementPortalRepository().markQuotationRead({
      quotation_id: "other-quote-id",
      supplier_id: "authenticated-supplier-id",
      user_id: "supplier-user-id",
    });

    expect(result).toBeNull();
    expect(prismaMock.supplierQuotation.findFirst).toHaveBeenCalledWith({
      where: {
        id: "other-quote-id",
        supplier_id: "authenticated-supplier-id",
      },
      select: { id: true },
    });
    expect(prismaMock.supplierQuotationRead.upsert).not.toHaveBeenCalled();
  });
});
