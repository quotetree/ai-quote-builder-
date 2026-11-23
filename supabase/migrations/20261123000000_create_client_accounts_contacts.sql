-- Saved client accounts (companies) and contacts (people) per organization.
--
-- Populated automatically when a project is created with a client company / client name
-- (and when the user picks "Add new" in the Create Project sheet). They power the
-- type-ahead suggestions for "Client company" (accounts) and "Client name" (contacts),
-- which in turn feed the proposal builder's standard fields.
--
-- name_key / account_key are generated, normalised columns used purely for de-duplication
-- (case- and whitespace-insensitive) so PostgREST can upsert on them.

CREATE TABLE IF NOT EXISTS client_accounts (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text        NOT NULL,
  name_key        text        GENERATED ALWAYS AS (lower(btrim(name))) STORED,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT client_accounts_org_name_key UNIQUE (organization_id, name_key),
  CONSTRAINT client_accounts_name_not_blank CHECK (btrim(name) <> '')
);

CREATE TABLE IF NOT EXISTS client_contacts (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  -- Optional: the account (company) this contact belongs to.
  account_id      uuid        REFERENCES client_accounts(id) ON DELETE SET NULL,
  name            text        NOT NULL,
  name_key        text        GENERATED ALWAYS AS (lower(btrim(name))) STORED,
  -- NULL account_id would never collide in a UNIQUE constraint, so collapse it to a fixed uuid.
  account_key     uuid        GENERATED ALWAYS AS (
                    COALESCE(account_id, '00000000-0000-0000-0000-000000000000'::uuid)
                  ) STORED,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT client_contacts_org_account_name_key UNIQUE (organization_id, account_key, name_key),
  CONSTRAINT client_contacts_name_not_blank CHECK (btrim(name) <> '')
);

CREATE INDEX IF NOT EXISTS idx_client_accounts_org_updated
  ON client_accounts (organization_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_contacts_org_updated
  ON client_contacts (organization_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_contacts_account
  ON client_contacts (account_id);

ALTER TABLE client_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_contacts ENABLE ROW LEVEL SECURITY;

-- Org members can read / create / update / delete their organization's accounts and contacts.
CREATE POLICY "client_accounts_select" ON client_accounts FOR SELECT
  USING (organization_id IN (
    SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()
  ));
CREATE POLICY "client_accounts_insert" ON client_accounts FOR INSERT
  WITH CHECK (organization_id IN (
    SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()
  ));
CREATE POLICY "client_accounts_update" ON client_accounts FOR UPDATE
  USING (organization_id IN (
    SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()
  ));
CREATE POLICY "client_accounts_delete" ON client_accounts FOR DELETE
  USING (organization_id IN (
    SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()
  ));

CREATE POLICY "client_contacts_select" ON client_contacts FOR SELECT
  USING (organization_id IN (
    SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()
  ));
CREATE POLICY "client_contacts_insert" ON client_contacts FOR INSERT
  WITH CHECK (organization_id IN (
    SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()
  ));
CREATE POLICY "client_contacts_update" ON client_contacts FOR UPDATE
  USING (organization_id IN (
    SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()
  ));
CREATE POLICY "client_contacts_delete" ON client_contacts FOR DELETE
  USING (organization_id IN (
    SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()
  ));

-- ── Backfill from existing projects ─────────────────────────────────────────
-- Only runs if the project client-details columns exist (20261120000000 migration).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'client_company'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'projects' AND column_name = 'client_name'
  ) THEN
    INSERT INTO client_accounts (organization_id, name)
    SELECT DISTINCT ON (p.organization_id, lower(btrim(p.client_company)))
           p.organization_id, btrim(p.client_company)
    FROM projects p
    WHERE p.organization_id IS NOT NULL
      AND p.status <> 'deleted'
      AND p.client_company IS NOT NULL
      AND btrim(p.client_company) <> ''
    ORDER BY p.organization_id, lower(btrim(p.client_company)), p.updated_at DESC
    ON CONFLICT DO NOTHING;

    INSERT INTO client_contacts (organization_id, account_id, name)
    SELECT DISTINCT ON (p.organization_id, a.id, lower(btrim(p.client_name)))
           p.organization_id, a.id, btrim(p.client_name)
    FROM projects p
    LEFT JOIN client_accounts a
      ON a.organization_id = p.organization_id
     AND a.name_key = lower(btrim(p.client_company))
    WHERE p.organization_id IS NOT NULL
      AND p.status <> 'deleted'
      AND p.client_name IS NOT NULL
      AND btrim(p.client_name) <> ''
    ORDER BY p.organization_id, a.id, lower(btrim(p.client_name)), p.updated_at DESC
    ON CONFLICT DO NOTHING;
  END IF;
END $$;
