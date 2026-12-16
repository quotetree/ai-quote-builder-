-- Deals without a quote folder carry this address into the project on creation.
ALTER TABLE public.crm_opportunities ADD COLUMN IF NOT EXISTS installation_address text;
