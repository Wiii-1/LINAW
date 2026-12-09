export type QuotationReadStatus = {
  is_read?: boolean;
  read_at?: string | null;
  created_at?: string | null;
};

export function quotationReadPresentation(isRead: boolean) {
  return {
    unread: !isRead,
    identifierClassName: isRead ? "font-normal" : "font-semibold",
    supplierClassName: isRead ? "" : "font-semibold",
    rowClassName: isRead ? undefined : "bg-primary/5 hover:bg-primary/10",
    cardClassName: isRead
      ? "border-border/70 bg-background hover:bg-muted/20"
      : "border-primary/30 bg-primary/5 hover:bg-primary/10",
  };
}

export function sortQuotationsUnreadFirst<T extends QuotationReadStatus>(
  quotations: T[],
): T[] {
  return [...quotations].sort((left, right) => {
    const readOrder = Number(Boolean(left.is_read)) - Number(Boolean(right.is_read));
    if (readOrder !== 0) return readOrder;

    const leftCreatedAt = left.created_at ? Date.parse(left.created_at) : NaN;
    const rightCreatedAt = right.created_at ? Date.parse(right.created_at) : NaN;
    if (!Number.isFinite(leftCreatedAt) || !Number.isFinite(rightCreatedAt)) {
      return 0;
    }
    return rightCreatedAt - leftCreatedAt;
  });
}

/** Load the detail first, then persist its read state only for an explicit open. */
export async function openQuotationAndMarkRead<
  T extends { is_read?: boolean; read_at?: string | null },
>(
  loadDetail: () => Promise<T>,
  markRead: () => Promise<{ is_read: true; read_at: string }>,
): Promise<T & { is_read: true; read_at: string }> {
  const detail = await loadDetail();
  const readStatus = await markRead();
  return { ...detail, ...readStatus } as T & {
    is_read: true;
    read_at: string;
  };
}