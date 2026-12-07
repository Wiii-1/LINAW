import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuditTrailService } from "../../../modules/audit_trail/auditTrailService.js";

const repository = {
  listAudits: vi.fn(),
  findAuditByid: vi.fn(),
  findAuditByEvent: vi.fn(),
  findAuditForVerification: vi.fn(),
  findById: vi.fn(),
  getPurchaseOrderSnapshot: vi.fn(),
  createAuditTrail: vi.fn(),
  createAuditHash: vi.fn(),
  createAuditTrailBlockchainRefs: vi.fn(),
  updateAuditTrail: vi.fn(),
};

const blockchainAdapter = {
  anchorAudit: vi.fn(),
  getAudit: vi.fn(),
};

const intermediateEvent = {
  tenantId: "tenant-id",
  companyId: "company-id",
  actorId: "user-id",
  entityType: "RFQ" as const,
  entityId: "rfq-id",
  action: "RFQ_CREATED" as const,
  metadata: { rfqId: "rfq-id", purchaseRequisitionId: "pr-id" },
};

const completedEvent = {
  tenantId: "tenant-id",
  companyId: "company-id",
  actorId: "user-id",
  entityType: "PURCHASE_ORDER" as const,
  entityId: "po-id",
  action: "COMPLETED" as const,
  metadata: {
    purchaseOrderId: "po-id",
    previousStatus: "ORDERED",
    status: "COMPLETED",
  },
};

describe("AuditTrailService.createPOMAuditTrail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    repository.findAuditByEvent.mockResolvedValue(null);
    repository.createAuditTrail.mockResolvedValue({ id: "audit-id" });
    repository.createAuditHash.mockResolvedValue(undefined);
    repository.createAuditTrailBlockchainRefs.mockResolvedValue(undefined);
    repository.updateAuditTrail.mockResolvedValue(undefined);
    repository.getPurchaseOrderSnapshot.mockResolvedValue({
      purchase_order_id: "po-id",
      po_number: "po-number",
      company: { id: "company-id", name: "Company" },
      supplier: { id: "supplier-id", name: "Supplier" },
      currency_code: "USD",
      final_amount: 100,
      order_date: new Date(),
      items: [],
      approvals: [],
      receipt: null,
    });
    blockchainAdapter.anchorAudit.mockResolvedValue({
      transactionHash: "0xtransaction",
      blockNumber: 42,
      anchoredAt: 1_700_000_000,
    });
    blockchainAdapter.getAudit.mockResolvedValue({ anchoredAt: 0 });
  });

  it("records an intermediate POM audit event without anchoring", async () => {
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await service.createPOMAuditTrail(intermediateEvent);

    expect(repository.createAuditHash).toHaveBeenCalledOnce();
    expect(blockchainAdapter.anchorAudit).not.toHaveBeenCalled();
  });

  it("anchors only a completed purchase-order transition", async () => {
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await service.createPOMAuditTrail(completedEvent);

    expect(blockchainAdapter.anchorAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        auditId: "audit-id",
        eventType: "COMPLETED",
        hashValue: expect.stringMatching(/^[0-9a-f]{64}$/),
      }),
    );
    expect(repository.updateAuditTrail).toHaveBeenCalledWith(
      "audit-id",
      "SUCCESS",
    );
  });

  it("persists the audit row before invoking the adapter", async () => {
    const callOrder: string[] = [];
    repository.createAuditTrail.mockImplementation(async () => {
      callOrder.push("audit");
      return { id: "audit-id" };
    });
    blockchainAdapter.anchorAudit.mockImplementation(async () => {
      callOrder.push("adapter");
      return {
        transactionHash: "0xtransaction",
        blockNumber: 42,
        anchoredAt: 1_700_000_000,
      };
    });
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await service.createPOMAuditTrail(completedEvent);

    expect(callOrder).toEqual(["audit", "adapter"]);
  });

  it("persists a failed result and rethrows adapter failures", async () => {
    const error = new Error("rpc unavailable");
    blockchainAdapter.anchorAudit.mockRejectedValue(error);
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await expect(service.createPOMAuditTrail(completedEvent)).rejects.toBe(error);

    expect(repository.updateAuditTrail).toHaveBeenCalledWith(
      "audit-id",
      "FAILED",
    );
  });

  it("does not invoke the adapter when audit-row persistence fails", async () => {
    const error = new Error("audit database unavailable");
    repository.createAuditTrail.mockRejectedValue(error);
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await expect(service.createPOMAuditTrail(intermediateEvent)).rejects.toBe(error);

    expect(blockchainAdapter.anchorAudit).not.toHaveBeenCalled();
    expect(repository.updateAuditTrail).not.toHaveBeenCalled();
  });

  it("does not invoke persistence or the adapter for a duplicate event", async () => {
    repository.findAuditByEvent.mockResolvedValue({
      id: "existing-audit-id",
      result: "SUCCESS",
      snapshot_json: intermediateEvent.metadata,
      hash: {
        id: "hash-id",
        tenant_id: "tenant-id",
        audit_trail_id: "existing-audit-id",
        hash_algorithm: "SHA-256",
        hash_value: "hash-value",
        created_at: new Date(),
      },
      blockchain_ref: null,
    });
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await expect(
      service.createPOMAuditTrail(intermediateEvent),
    ).resolves.toEqual(expect.objectContaining({ id: "existing-audit-id" }));

    expect(repository.createAuditTrail).not.toHaveBeenCalled();
    expect(blockchainAdapter.anchorAudit).not.toHaveBeenCalled();
  });

  it("does not resubmit an already-confirmed completion anchor", async () => {
    repository.findAuditByEvent.mockResolvedValue({
      id: "existing-audit-id",
      result: "FAILED",
      snapshot_json: completedEvent.metadata,
      hash: {
        id: "hash-id",
        tenant_id: "tenant-id",
        audit_trail_id: "existing-audit-id",
        hash_algorithm: "SHA-256",
        hash_value: "hash-value",
        created_at: new Date(),
      },
      blockchain_ref: null,
    });
    blockchainAdapter.getAudit.mockResolvedValue({ anchoredAt: 1_700_000_000 });
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await expect(service.createPOMAuditTrail(completedEvent)).rejects.toThrow(
      "already anchored",
    );

    expect(blockchainAdapter.anchorAudit).not.toHaveBeenCalled();
  });

  it("recovers when concurrent event creation loses the unique race", async () => {
    const existingAudit = {
      id: "existing-audit-id",
      result: null,
      snapshot_json: intermediateEvent.metadata,
      hash: {
        id: "hash-id",
        tenant_id: "tenant-id",
        audit_trail_id: "existing-audit-id",
        hash_algorithm: "SHA-256",
        hash_value: "hash-value",
        created_at: new Date(),
      },
      blockchain_ref: null,
    };
    repository.findAuditByEvent
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingAudit);
    repository.createAuditTrail.mockRejectedValue({ code: "P2002" });
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await expect(
      service.createPOMAuditTrail(intermediateEvent),
    ).resolves.toEqual(existingAudit);

    expect(repository.findAuditByEvent).toHaveBeenCalledTimes(2);
    expect(blockchainAdapter.anchorAudit).not.toHaveBeenCalled();
  });

  it("allows identical content hashes for distinct audit events", async () => {
    const firstEvent = {
      ...intermediateEvent,
      entityId: "quotation-id",
      action: "QUOTATION_SUBMITTED" as const,
    };
    const secondEvent = {
      ...firstEvent,
      action: "QUOTATION_SELECTED" as const,
    };
    repository.createAuditTrail
      .mockResolvedValueOnce({ id: "audit-one" })
      .mockResolvedValueOnce({ id: "audit-two" });

    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await service.createPOMAuditTrail(firstEvent);
    await service.createPOMAuditTrail(secondEvent);

    const hashes = repository.createAuditHash.mock.calls.map(
      ([input]) => input.hash_value,
    );
    expect(hashes).toHaveLength(2);
    expect(hashes[0]).toBe(hashes[1]);
  });

  it("reports a recorded intermediate event as unanchored", async () => {
    const snapshot = {};
    const hashBuffer = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(snapshot)),
    );
    const storedHash = Array.from(new Uint8Array(hashBuffer))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    repository.findById.mockResolvedValue({ tenant_id: "tenant-id" });
    repository.findAuditForVerification.mockResolvedValue({
      id: "audit-id",
      entity_id: "po-id",
      result: null,
      snapshot_json: {},
      hash: { hash_value: storedHash },
      blockchain_ref: null,
    });
    repository.getPurchaseOrderSnapshot.mockResolvedValue(snapshot);
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await expect(
      service.auditIntegrity({
        audit_id: "audit-id",
        user_id: "user-id",
        tenant_id: "tenant-id",
        company_id: "company-id",
      }),
    ).resolves.toEqual({
      status: "UNANCHORED",
      databaseHash: storedHash,
      currentHash: storedHash,
    });
  });

  it("returns tenant-scoped actor and business references for report details", async () => {
    const snapshot = {
      purchase_order_id: "9a4032f3-0ecb-4eac-bb3e-f3ef8a9bd642",
      po_number: "PO-20261110-001",
      company: {
        id: "97f87690-9f45-4d54-9aec-2025c3f7cb7e",
        name: "Aqui",
      },
    };
    repository.findById.mockResolvedValue({ tenant_id: "tenant-id" });
    repository.findAuditByid.mockResolvedValue({
      id: "audit-id",
      tenant_id: "tenant-id",
      actor_user_id: "actor-id",
      actor_user: {
        tenant_id: "tenant-id",
        first_name: "Ada",
        last_name: "Lovelace",
      },
      entity_type: "PURCHASE_ORDER",
      entity_id: "9a4032f3-0ecb-4eac-bb3e-f3ef8a9bd642",
      entity_reference: "PO-20261110-001",
      action: "COMPLETED",
      result: "SUCCESS",
      snapshot_json: snapshot,
      created_at: new Date("2026-11-10T01:03:00.000Z"),
      hash: { hash_algorithm: "SHA-256", hash_value: "stored-hash" },
      blockchain_ref: {
        network_ref: "test-network",
        blockchain_transaction_hash: "0xtransaction",
        block_number: 42n,
        anchored_at: new Date("2026-11-10T01:04:00.000Z"),
      },
    });
    blockchainAdapter.getAudit.mockResolvedValue({
      auditId: "audit-id",
      hashValue: "stored-hash",
      eventType: "COMPLETED",
      anchoredAt: 1_794_270_240,
    });

    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );
    const result = await service.searchAudit({
      audit_id: "audit-id",
      user_id: "user-id",
      tenant_id: "tenant-id",
      company_id: "company-id",
    });

    expect(repository.findAuditByid).toHaveBeenCalledWith(
      "audit-id",
      "tenant-id",
      "company-id",
    );
    expect(result.audit).toEqual(
      expect.objectContaining({
        actor_user_id: "actor-id",
        actor_name: "Ada Lovelace",
        entity_id: "9a4032f3-0ecb-4eac-bb3e-f3ef8a9bd642",
        entity_reference: "PO-20261110-001",
        blockchain_ref: expect.objectContaining({ block_number: "42" }),
        hash: expect.objectContaining({ hash_value: "stored-hash" }),
        snapshot_json: snapshot,
        snapshot_presentation: {
          "Purchase order number": "PO-20261110-001",
          Company: { Name: "Aqui" },
        },
      }),
    );
    expect(result.blockchain).toEqual(
      expect.objectContaining({ hashValue: "stored-hash" }),
    );
  });

  it("handles missing actor records without exposing the actor UUID", async () => {
    repository.findById.mockResolvedValue({ tenant_id: "tenant-id" });
    repository.findAuditByid.mockResolvedValue({
      id: "audit-id",
      tenant_id: "tenant-id",
      actor_user_id: "deleted-actor-id",
      actor_user: null,
      entity_type: "RFQ",
      entity_id: "rfq-id",
      entity_reference: "RFQ-20261110-001",
      action: "RFQ_CREATED",
      result: null,
      snapshot_json: { rfq_number: "RFQ-20261110-001" },
      created_at: new Date("2026-11-10T01:03:00.000Z"),
      hash: null,
      blockchain_ref: null,
    });
    blockchainAdapter.getAudit.mockResolvedValue(null);
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    const result = await service.searchAudit({
      audit_id: "audit-id",
      user_id: "user-id",
      tenant_id: "tenant-id",
      company_id: "company-id",
    });

    expect(result.audit.actor_name).toBeNull();
    expect(result.audit.entity_reference).toBe("RFQ-20261110-001");
  });

  it("does not return report details for an out-of-scope audit", async () => {
    repository.findById.mockResolvedValue({ tenant_id: "tenant-id" });
    repository.findAuditByid.mockResolvedValue(null);
    const service = new AuditTrailService(
      repository as never,
      blockchainAdapter as never,
    );

    await expect(
      service.searchAudit({
        audit_id: "audit-id",
        user_id: "user-id",
        tenant_id: "tenant-id",
        company_id: "other-company-id",
      }),
    ).rejects.toThrow("Audit trail not found");
    expect(blockchainAdapter.getAudit).not.toHaveBeenCalled();
  });
});