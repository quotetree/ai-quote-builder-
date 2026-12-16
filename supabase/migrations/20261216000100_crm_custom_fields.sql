-- Record-specific fields inherit the CRM record's existing access policies.
ALTER TABLE public.client_contacts ADD COLUMN IF NOT EXISTS custom_fields jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.client_accounts ADD COLUMN IF NOT EXISTS custom_fields jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.crm_opportunities ADD COLUMN IF NOT EXISTS custom_fields jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Only definitions are shared. Values stay on the individual CRM records.
CREATE TABLE public.crm_shared_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  entity text NOT NULL CHECK (entity IN ('contact','account','opportunity')),
  section text NOT NULL,
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 60),
  type text NOT NULL CHECK (type IN ('text','tel','email','date','number','url')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX crm_shared_field_names ON public.crm_shared_fields
  (organization_id, entity, section, lower(trim(label)));
ALTER TABLE public.crm_shared_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY crm_shared_fields_members ON public.crm_shared_fields FOR ALL TO authenticated
  USING (organization_id IN (SELECT organization_id FROM public.organization_memberships WHERE user_id = auth.uid()))
  WITH CHECK (organization_id IN (SELECT organization_id FROM public.organization_memberships WHERE user_id = auth.uid()));
