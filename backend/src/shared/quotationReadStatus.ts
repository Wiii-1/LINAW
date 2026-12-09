export type QuotationReadProjection = {
  quotation_reads: Array<{ read_at: Date }>;
};

export function withQuotationReadStatus<T extends QuotationReadProjection>(
  quotation: T,
) {
  const { quotation_reads, ...record } = quotation;
  const readAt = quotation_reads[0]?.read_at ?? null;

  return {
    ...record,
    is_read: readAt !== null,
    read_at: readAt,
  };
}

export function sortQuotationsUnreadFirst<
  T extends { is_read: boolean; created_at: Date | string },
>(quotations: T[]): T[] {
  return [...quotations].sort((left, right) => {
    const readOrder = Number(left.is_read) - Number(right.is_read);
    if (readOrder !== 0) return readOrder;

    return (
      new Date(right.created_at).getTime() -
      new Date(left.created_at).getTime()
    );
  });
}