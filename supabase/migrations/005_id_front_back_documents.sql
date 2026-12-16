ALTER TABLE public.customer_documents
  DROP CONSTRAINT IF EXISTS customer_documents_document_type_check;

ALTER TABLE public.customer_documents
  ADD CONSTRAINT customer_documents_document_type_check
  CHECK (document_type IN ('driving_licence_front', 'driving_licence_back', 'id_front', 'id_back', 'id', 'emirates_id', 'passport', 'idp'));
