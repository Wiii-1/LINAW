import { describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    rFQ: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    supplierQuotation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    supplierQuotationRead: {
      upsert: vi.fn(),
    },
    auditTrail: {
      findFirst: vi.fn(),
    },
    approvalRequest: {
      findFirst: vi.fn(),
    },
    purchaseOrder: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("../../../config/database.js", () => ({ prisma: prismaMock }));

import { PurchaseOrderManagementRepository } from "../../../modules/purchase_order_management/purchaseOrderManagementRepository.js";
import { SupplierManagementPortalRepository } from "../../../modules/supplier_management/supplierManagementPortal/supplierManagementPortalRepository.js";

describe("RFQ repository workflow", () => {
  it("allocates a human-readable RFQ number inside the creation transaction", async () => {
    const tx = {
      $executeRaw: vi.fn(),
      rFQ: {
        findMany: vi.fn().mockResolvedValue([
          { rfq_number: "RFQ-20261110-001" },
          { rfq_number: "RFQ-20261110-003" },
        ]),
        create: vi.fn().mockImplementation(async ({ data }) => data),
      },
    };
    prismaMock.$transaction.mockImplementation(async (callback) => callback(tx));

    const result = await new PurchaseOrderManagementRepository().createRFQS({
      id: "rfq-id",
      tenant_id: "tenant-id",
      company_id: "company-id",
      rfq_number: "",
      purchase_requisition_id: "requisition-id",
      created_by_user_id: "user-id",
      title: "Office equipment quotation",
      description: undefined,
      closing_date: new Date("2026-11-10T02:00:00.000Z"),
      status: "DRAFT",
      created_at: new Date("2026-11-10T02:00:00.000Z"),
      items: [],
    });

    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(result.rfq_number).toBe("RFQ-20261110-004");
  });

  it("returns the purchasing company name for supplier RFQs", async () => {
    prismaMock.rFQ.findMany.mockResolvedValue([]);

    await new SupplierManagementPortalRepository().getAvailableRFQs({
      supplier_id: "supplier-id",
    });

    expect(prismaMock.rFQ.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: {
          items: true,
          company: {
            select: {
              legal_name: true,
              display_name: true,
            },
          },
          purchase_requisition: {
            select: { pr_number: true },
          },
        },
      }),
    );
  });

  it("loads quotation references through the RFQ relation", async () => {
    prismaMock.supplierQuotation.findMany.mockResolvedValue([]);

    await new PurchaseOrderManagementRepository().getQuotationList({
      tenant_id: "tenant-id",
      company_id: "company-id",
      rfq_id: "rfq-id",
      user_id: "buyer-user-id",
    });

    expect(prismaMock.supplierQuotation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenant_id: "tenant-id",
          company_id: "company-id",
          rfq_id: "rfq-id",
        },
        include: expect.objectContaining({
          quotation_reads: {
            where: { user_id: "buyer-user-id" },
            select: { read_at: true },
            take: 1,
          },
          rfq: {
            select: {
              id: true,
              rfq_number: true,
              title: true,
              purchase_requisition: {
                select: { pr_number: true },
              },
            },
          },
        }),
      }),
    );
  });

  it("loads only the authenticated buyer's read state with quotation details", async () => {
    prismaMock.supplierQuotation.findFirst.mockResolvedValue(null);

    await new PurchaseOrderManagementRepository().getQuotation({
      tenant_id: "tenant-id",
      company_id: "company-id",
      rfq_id: "rfq-id",
      quotation_id: "quote-id",
      user_id: "buyer-user-id",
    });

    expect(prismaMock.supplierQuotation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "quote-id",
          tenant_id: "tenant-id",
          company_id: "company-id",
          rfq_id: "rfq-id",
        },
        include: expect.objectContaining({
          quotation_reads: {
            where: { user_id: "buyer-user-id" },
            select: { read_at: true },
            take: 1,
          },
        }),
      }),
    );
  });

  it("creates one buyer read record per user and preserves its first timestamp", async () => {
    const readAt = new Date("2026-12-07T10:00:00.000Z");
    prismaMock.supplierQuotation.findFirst.mockResolvedValue({ id: "quote-id" });
    prismaMock.supplierQuotationRead.upsert.mockResolvedValue({ read_at: readAt });
    const repository = new PurchaseOrderManagementRepository();
    const baseInput = {
      tenant_id: "tenant-id",
      company_id: "company-id",
      rfq_id: "rfq-id",
      quotation_id: "quote-id",
    };

    const first = await repository.markQuotationRead({
      ...baseInput,
      user_id: "buyer-a",
    });
    const repeated = await repository.markQuotationRead({
      ...baseInput,
      user_id: "buyer-a",
    });
    await repository.markQuotationRead({ ...baseInput, user_id: "buyer-b" });

    expect(first?.read_at).toBe(readAt);
    expect(repeated?.read_at).toBe(readAt);
    expect(prismaMock.supplierQuotationRead.upsert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          supplier_quotation_id_user_id: {
            supplier_quotation_id: "quote-id",
            user_id: "buyer-a",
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
            user_id: "buyer-b",
          },
        },
      }),
    );
  });

  it("does not create buyer read state for a quotation outside the company scope", async () => {
    prismaMock.supplierQuotation.findFirst.mockResolvedValue(null);

    const result = await new PurchaseOrderManagementRepository().markQuotationRead({
      tenant_id: "tenant-id",
      company_id: "other-company-id",
      rfq_id: "rfq-id",
      quotation_id: "quote-id",
      user_id: "buyer-user-id",
    });

    expect(result).toBeNull();
    expect(prismaMock.supplierQuotationRead.upsert).not.toHaveBeenCalled();
    expect(prismaMock.supplierQuotation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "quote-id",
          tenant_id: "tenant-id",
          company_id: "other-company-id",
          rfq_id: "rfq-id",
        },
      }),
    );
  });

  it("loads PO details through valid Purchase Requisition relations", async () => {
    prismaMock.purchaseOrder.findFirst.mockResolvedValue(null);

    await new PurchaseOrderManagementRepository().getPO({
      po_id: "po-id",
      tenant_id: "tenant-id",
      company_id: "company-id",
    });

    const query = prismaMock.purchaseOrder.findFirst.mock.calls[0]?.[0];
    expect(query.include.purchase_requisition).toEqual({
      include: { items: true },
    });
    expect(query.include.purchase_requisition.include.rfq).toBeUndefined();
  });

  it("returns completion and approval references for an in-scope completed PO", async () => {
    const completionDate = new Date("2026-11-10T01:03:00.000Z");
    const approvalDate = new Date("2026-11-09T14:00:00.000Z");
    prismaMock.purchaseOrder.findFirst.mockResolvedValue({
      id: "po-id",
      status: "COMPLETED",
      po_number: "PO-20261110-001",
      items: [
        {
          line_no: 1,
          description: "Laptop",
          quantity: "2",
          unit_of_measure: "EA",
          unit_price: "250.00",
          total_price: "500.00",
        },
      ],
      company: { display_name: "Aqui", legal_name: "Aqui Ltd" },
      supplier: { company: { display_name: "Supplier Co" } },
    });
    prismaMock.auditTrail.findFirst.mockResolvedValue({
      created_at: completionDate,
    });
    prismaMock.approvalRequest.findFirst.mockResolvedValue({
      actions: [
        {
          action: "APPROVED",
          acted_at: approvalDate,
          acted_by_user: {
            tenant_id: "tenant-id",
            first_name: "Ari",
            last_name: "Reviewer",
          },
        },
      ],
    });

    const result = await new PurchaseOrderManagementRepository().getPO({
      po_id: "po-id",
      tenant_id: "tenant-id",
      company_id: "company-id",
    });

    expect(result).toEqual(
      expect.objectContaining({
        po_number: "PO-20261110-001",
        company: { display_name: "Aqui", legal_name: "Aqui Ltd" },
        supplier: { company: { display_name: "Supplier Co" } },
        items: [
          expect.objectContaining({
            description: "Laptop",
            quantity: "2",
            unit_price: "250.00",
            total_price: "500.00",
          }),
        ],
        completion_date: completionDate,
        approval_actions: [
          {
            action: "APPROVED",
            acted_at: approvalDate,
            actor_name: "Ari Reviewer",
          },
        ],
      }),
    );
    expect(prismaMock.purchaseOrder.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "po-id",
          tenant_id: "tenant-id",
          company_id: "company-id",
        },
      }),
    );
    expect(prismaMock.auditTrail.findFirst).toHaveBeenCalledWith({
      where: {
        tenant_id: "tenant-id",
        entity_type: "PURCHASE_ORDER",
        entity_id: "po-id",
        action: "COMPLETED",
      },
      select: { created_at: true },
    });
    expect(prismaMock.approvalRequest.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenant_id: "tenant-id",
          company_id: "company-id",
          entity_type: "PURCHASE_ORDER",
          entity_id: "po-id",
        },
      }),
    );
  });

  it("does not assign a completion timestamp to an incomplete PO", async () => {
    prismaMock.purchaseOrder.findFirst.mockResolvedValue({
      id: "po-id",
      status: "ORDERED",
    });
    prismaMock.approvalRequest.findFirst.mockResolvedValue({ actions: [] });

    const result = await new PurchaseOrderManagementRepository().getPO({
      po_id: "po-id",
      tenant_id: "tenant-id",
      company_id: "company-id",
    });

    expect(result?.completion_date).toBeNull();
    expect(result?.approval_actions).toEqual([]);
    expect(prismaMock.auditTrail.findFirst).not.toHaveBeenCalled();
  });

  it("creates assignments for active supplier relationships when publishing", async () => {
    const tx = {
      rFQ: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findFirst: vi.fn().mockResolvedValue({ id: "rfq-id", items: [] }),
      },
      supplierCompanyRelationship: {
        findMany: vi.fn().mockResolvedValue([
          { supplier_id: "supplier-a" },
          { supplier_id: "supplier-b" },
        ]),
      },
      rFQSupplierAssignment: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
    };
    prismaMock.$transaction.mockImplementation(async (callback) => callback(tx));

    await new PurchaseOrderManagementRepository().publishRfq({
      rfq_id: "rfq-id",
      tenant_id: "tenant-id",
      company_id: "company-id",
    });

    expect(tx.rFQSupplierAssignment.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenant_id: "tenant-id",
          company_id: "company-id",
          rfq_id: "rfq-id",
          supplier_id: "supplier-a",
        },
        {
          tenant_id: "tenant-id",
          company_id: "company-id",
          rfq_id: "rfq-id",
          supplier_id: "supplier-b",
        },
      ],
      skipDuplicates: true,
    });
  });
});
