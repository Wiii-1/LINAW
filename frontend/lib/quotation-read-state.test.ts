import assert from "node:assert/strict";
import test from "node:test";
import {
  openQuotationAndMarkRead,
  quotationReadPresentation,
  sortQuotationsUnreadFirst,
} from "./quotation-read-state";

test("sorts unread quotations first and newest-first within each read group", () => {
  const quotations = [
    { id: "read-old", is_read: true, created_at: "2026-01-01T00:00:00Z" },
    { id: "unread-old", is_read: false, created_at: "2026-01-02T00:00:00Z" },
    { id: "read-new", is_read: true, created_at: "2026-01-04T00:00:00Z" },
    { id: "unread-new", is_read: false, created_at: "2026-01-03T00:00:00Z" },
  ];

  assert.deepEqual(
    sortQuotationsUnreadFirst(quotations).map(({ id }) => id),
    ["unread-new", "unread-old", "read-new", "read-old"],
  );
  assert.equal(quotations[0]?.id, "read-old");
});

test("uses distinct visual state only for unread quotations", () => {
  const unread = quotationReadPresentation(false);
  const read = quotationReadPresentation(true);

  assert.equal(unread.unread, true);
  assert.match(unread.identifierClassName, /font-semibold/);
  assert.match(unread.rowClassName ?? "", /bg-primary/);
  assert.match(unread.cardClassName, /bg-primary/);
  assert.equal(read.unread, false);
  assert.equal(read.rowClassName, undefined);
  assert.match(read.identifierClassName, /font-normal/);
  assert.match(read.cardClassName, /bg-background/);
});

test("marks read only after the explicit detail loader resolves", async () => {
  const calls: string[] = [];

  const detail = await openQuotationAndMarkRead(
    async () => {
      calls.push("detail");
      return {
        id: "quote-1",
        is_read: false as boolean,
        read_at: null as string | null,
      };
    },
    async () => {
      calls.push("mark-read");
      return { is_read: true, read_at: "2026-12-07T10:00:00.000Z" };
    },
  );

  assert.deepEqual(calls, ["detail", "mark-read"]);
  assert.equal(detail.is_read, true);
  assert.equal(detail.read_at, "2026-12-07T10:00:00.000Z");
});

test("does not mark read when detail loading fails", async () => {
  let markReadCalled = false;

  await assert.rejects(
    openQuotationAndMarkRead(
      async () => {
        throw new Error("not authorized");
      },
      async () => {
        markReadCalled = true;
        return { is_read: true, read_at: "2026-12-07T10:00:00.000Z" };
      },
    ),
    /not authorized/,
  );
  assert.equal(markReadCalled, false);
});