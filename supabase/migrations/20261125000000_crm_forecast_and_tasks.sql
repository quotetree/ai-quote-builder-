-- CRM (phase 2): pipeline forecast + tasks.
--
-- Forecast
--   Every project (crm_opportunities row) gets a forecast category and a date.
--     forecasted      - we expect it to close in the month of its forecast date (commit)
--     non_forecasted  - open, but not expected to close that month (upside / later)
--     won             - the customer approved it (date = date won)
--     stale           - disqualified (date = date disqualified)
--     expired         - the quote is void / no longer applicable (date = date voided)
--   "Pipeline" = won + forecasted + non_forecasted. Stale and expired are NOT in the pipeline.
--   The date reuses the existing close_date column, so there is only ever one date per project.
--
-- Tasks
--   crm_tasks: to-dos with a due date and an assignee, optionally tied to a project,
--   account and/or contact.
--
-- Safe to run more than once. Nothing here changes or removes existing data.

-- ── Forecast columns ────────────────────────────────────────────────────────
ALTER TABLE crm_opportunities
  ADD COLUMN IF NOT EXISTS forecast_category text NOT NULL DEFAULT 'non_forecasted',
  ADD COLUMN IF NOT EXISTS forecast_reason   text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'crm_opportunities_forecast_category_check'
  ) THEN
    ALTER TABLE crm_opportunities
      ADD CONSTRAINT crm_opportunities_forecast_category_check
      CHECK (forecast_category IN ('forecasted', 'non_forecasted', 'won', 'stale', 'expired'));
  END IF;
END $$;

-- Existing closed projects keep their meaning: won stays won, lost becomes stale.
UPDATE crm_opportunities
SET forecast_category = CASE WHEN status = 'won' THEN 'won' ELSE 'stale' END,
    close_date        = COALESCE(close_date, updated_at::date)
WHERE status IN ('won', 'lost')
  AND forecast_category = 'non_forecasted';

CREATE INDEX IF NOT EXISTS idx_crm_opps_forecast
  ON crm_opportunities (organization_id, forecast_category, close_date);

-- ── Tasks ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_tasks (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title           text        NOT NULL,
  notes           text,
  due_date        date,
  status          text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  priority        text        NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  assigned_to     uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  opportunity_id  uuid        REFERENCES crm_opportunities(id) ON DELETE CASCADE,
  account_id      uuid        REFERENCES client_accounts(id) ON DELETE CASCADE,
  contact_id      uuid        REFERENCES client_contacts(id) ON DELETE CASCADE,
  created_by      uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  completed_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT crm_tasks_title_not_blank CHECK (btrim(title) <> '')
);

CREATE INDEX IF NOT EXISTS idx_crm_tasks_org_status_due ON crm_tasks (organization_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_assignee       ON crm_tasks (assigned_to);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_opportunity    ON crm_tasks (opportunity_id);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_account        ON crm_tasks (account_id);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_contact        ON crm_tasks (contact_id);

ALTER TABLE crm_tasks ENABLE ROW LEVEL SECURITY;

-- Same org-membership policies as the rest of the CRM.
DO $$
DECLARE
  t text := 'crm_tasks';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = t || '_select') THEN
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING (organization_id IN (SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()))',
      t || '_select', t);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = t || '_insert') THEN
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR INSERT WITH CHECK (organization_id IN (SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()))',
      t || '_insert', t);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = t || '_update') THEN
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR UPDATE USING (organization_id IN (SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()))',
      t || '_update', t);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = t AND policyname = t || '_delete') THEN
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR DELETE USING (organization_id IN (SELECT organization_id FROM organization_memberships WHERE user_id = auth.uid()))',
      t || '_delete', t);
  END IF;
END $$;
