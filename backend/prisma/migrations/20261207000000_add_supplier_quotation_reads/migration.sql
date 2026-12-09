CREATE TABLE "SupplierQuotationRead" (
    "id" UUID NOT NULL,
    "supplier_quotation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "read_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierQuotationRead_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SupplierQuotationRead_supplier_quotation_id_user_id_key"
ON "SupplierQuotationRead"("supplier_quotation_id", "user_id");

CREATE INDEX "SupplierQuotationRead_user_id_idx"
ON "SupplierQuotationRead"("user_id");

ALTER TABLE "SupplierQuotationRead"
ADD CONSTRAINT "SupplierQuotationRead_supplier_quotation_id_fkey"
FOREIGN KEY ("supplier_quotation_id") REFERENCES "SupplierQuotation"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SupplierQuotationRead"
ADD CONSTRAINT "SupplierQuotationRead_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
