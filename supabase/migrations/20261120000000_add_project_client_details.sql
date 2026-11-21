-- Client / sender / installation details captured when a project is created.
-- These feed the proposal builder's standard fields (Client.Name, Client.Company,
-- Sender.Name, Sender.Company, Installation.Address) and power the
-- "select an existing customer / client" suggestions on the Create Project sheet.
--
-- All columns are optional so existing projects and the current create flow keep working.

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS client_name TEXT,
  ADD COLUMN IF NOT EXISTS client_company TEXT,
  ADD COLUMN IF NOT EXISTS sender_name TEXT,
  ADD COLUMN IF NOT EXISTS sender_company TEXT,
  ADD COLUMN IF NOT EXISTS installation_address TEXT;

COMMENT ON COLUMN projects.client_name IS 'Client contact name used by the proposal builder (Client.Name).';
COMMENT ON COLUMN projects.client_company IS 'Client company used by the proposal builder (Client.Company).';
COMMENT ON COLUMN projects.sender_name IS 'Sender name used by the proposal builder (Sender.Name).';
COMMENT ON COLUMN projects.sender_company IS 'Sender company used by the proposal builder (Sender.Company).';
COMMENT ON COLUMN projects.installation_address IS 'Installation address used by the proposal builder (Installation.Address).';

-- Speeds up the "existing customer" lookup (distinct client company / name per organization).
CREATE INDEX IF NOT EXISTS idx_projects_org_client
  ON projects (organization_id, client_company, client_name)
  WHERE client_company IS NOT NULL OR client_name IS NOT NULL;
