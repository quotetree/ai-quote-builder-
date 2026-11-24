-- CRM (phase 1): accounts, contacts, opportunities, pipeline stages, and an activity log.
--
-- Accounts and contacts build on the client_accounts / client_contacts tables created in
-- 20261123000000 (the same records that power the Create Project suggestions), extended
-- here with CRM fields. Opportunities link to a project (quote folder) via project_id.
--
-- Everything is organization-scoped with the same org-membership RLS used elsewhere.

-- ── Accounts: CRM fields ────────────────────────────────────────────────────
ALTER TABLE client_accounts
  ADD COLUMN IF NOT EXISTS type                text NOT NULL DEFAULT 'prospect',
  ADD COLUMN IF NOT EXISTS website             text,
  ADD COLUMN IF NOT EXISTS industry            text,
  ADD COLUMN IF NOT EXISTS phone               text,
  ADD COLUMN IF NOT EXISTS billing_address     text,
  ADD COLUMN IF NOT EXISTS shipping_address    text,
  ADD COLUMN IF NOT EXISTS owner_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source              text,
  ADD COLUMN IF NOT EXISTS notes               text,
  ADD COLUMN IF NOT EXISTS priority            text,
  ADD COLUMN IF NOT EXISTS territory           text,
  ADD COLUMN IF NOT EXISTS classification      text,
  ADD COLUMN IF NOT EXISTS relationship_status text,
  ADD COLUMN IF NOT EXISTS lifecycle           text;

-- ── Contacts: CRM fields ────────────────────────────────────────────────────
ALTER TABLE client_contacts
  ADD COLUMN IF NOT EXISTS first_name            text,
  ADD COLUMN IF NOT EXISTS last_name             text,
  ADD COLUMN IF NOT EXISTS title                 text,
  ADD COLUMN IF NOT EXISTS email                 text,
  ADD COLUMN IF NOT EXISTS phone                 text,
  ADD COLUMN IF NOT EXISTS mobile                text,
  ADD COLUMN IF NOT EXISTS role                  text,
  ADD COLUMN IF NOT EXISTS department            text,
  ADD COLUMN IF NOT EXISTS decision_authority    text,
  ADD COLUMN IF NOT EXISTS relationship_strength text,
  ADD COLUMN IF NOT EXISTS owner_id              uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source                text,
  ADD COLUMN IF NOT EXISTS notes                 text;

-- ── Pipeline stages (managed via "Manage fields") ───────────────────────────
CREATE TABLE IF NOT EXISTS crm_stages (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text        NOT NULL,
  name_key        text        GENERATED ALWAYS AS (lower(btrim(name))) STORED,
  position        integer     NOT NULL DEFAULT 0,
  probability     integer     NOT NULL DEFAULT 0 CHECK (probability BETWEEN 0 AND 100),
  -- 'open' stages are in the pipeline; 'won' / 'lost' stages close the opportunity.
  kind            text        NOT NULL DEFAULT 'open' CHECK (kind IN ('open', 'won', 'lost')),
  created_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT crm_stages_org_name_key UNIQUE (organization_id, name_key),
  CONSTRAINT crm_stages_name_not_blank CHECK (btrim(name) <> '')
);

-- ── Opportunities ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_opportunities (
  id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid          NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text          NOT NULL,
  account_id      uuid          REFERENCES client_accounts(id) ON DELETE SET NULL,
  contact_id      uuid          REFERENCES client_contacts(id) ON DELETE SET NULL,
  stage_id        uuid          REFERENCES crm_stages(id) ON DELETE SET NULL,
  amount          numeric(14,2) NOT NULL DEFAULT 0,
  probability     integer       CHECK (probability BETWEEN 0 AND 100),
  close_date      date,
  owner_id        uuid          REFERENCES auth.users(id) ON DELETE SET NULL,
  status          text          NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'won', 'lost')),
  source          text,
  notes           text,
  tags            text[]        NOT NULL DEFAULT '{}',
  -- The project (quote folder) created for / linked to this opportunity.
  project_id      uuid          REFERENCES projects(id) ON DELETE SET NULL,
  -- Ordering within a kanban column.
  position        double precision NOT NULL DEFAULT 0,
  created_by      uuid          REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz   NOT NULL DEFAULT now(),
  updated_at      timestamptz   NOT NULL DEFAULT now(),

  CONSTRAINT crm_opportunities_name_not_blank CHECK (btrim(name) <> '')
);

-- ── Activity log (notes / calls / emails logged against records) ────────────
CREATE TABLE IF NOT EXISTS crm_activities (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind            text        NOT NULL CHECK (kind IN ('note', 'call', 'email')),
  subject         text,
  body            text,
  account_id      uuid        REFERENCES client_accounts(id) ON DELETE CASCADE,
  contact_id      uuid        REFERENCES client_contacts(id) ON DELETE CASCADE,
  opportunity_id  uuid        REFERENCES crm_opportunities(id) ON DELETE CASCADE,
  created_by      uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_stages_org_position        ON crm_stages (organization_id, position);
CREATE INDEX IF NOT EXISTS idx_crm_opps_org_stage             ON crm_opportunities (organization_id, stage_id, position);
CREATE INDEX IF NOT EXISTS idx_crm_opps_account               ON crm_opportunities (account_id);
CREATE INDEX IF NOT EXISTS idx_crm_opps_contact               ON crm_opportunities (contact_id);
CREATE INDEX IF NOT EXISTS idx_crm_opps_project               ON crm_opportunities (project_id);
CREATE INDEX IF NOT EXISTS idx_crm_activities_org_created     ON crm_activities (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_activities_account         ON crm_activities (account_id);
CREATE INDEX IF NOT EXISTS idx_crm_activities_contact         ON crm_activities (contact_id);
CREATE INDEX IF NOT EXISTS idx_crm_activities_opportunity     ON crm_activities (opportunity_id);

-- ── RLS: org members have full access to their organization's CRM data ──────
ALTER TABLE crm_stages        ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_activities    ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_stages', 'crm_opportunities', 'crm_activities']
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING (organization_id IN (SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()))',
      t || '_select', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR INSERT WITH CHECK (organization_id IN (SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()))',
      t || '_insert', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR UPDATE USING (organization_id IN (SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()))',
      t || '_update', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR DELETE USING (organization_id IN (SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()))',
      t || '_delete', t);
  END LOOP;
END $$;
