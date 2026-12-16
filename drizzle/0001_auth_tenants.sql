-- Create the legacy workflow tables on a new database, or add tenant ownership
-- to existing tables without changing/deleting any existing rows. Existing rows
-- receive tenant_default, the bootstrap administrator's initial tenant.
BEGIN;

CREATE TABLE IF NOT EXISTS tenants (
  id text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users (email);
CREATE TABLE IF NOT EXISTS memberships (
  user_id text NOT NULL,
  tenant_id text NOT NULL,
  role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT memberships_user_tenant_pk PRIMARY KEY (user_id, tenant_id),
  CONSTRAINT memberships_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT memberships_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT memberships_role_check CHECK (role IN ('admin', 'user'))
);
CREATE INDEX IF NOT EXISTS memberships_tenant_idx ON memberships (tenant_id);
CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  token_hash text NOT NULL,
  csrf_token_hash text NOT NULL,
  user_id text NOT NULL,
  tenant_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sessions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT sessions_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_idx ON sessions (token_hash);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS sessions_user_tenant_idx ON sessions (user_id, tenant_id);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS csrf_token_hash text;
-- Sessions created by a pre-CSRF version cannot be upgraded safely; revoke them.
DELETE FROM sessions WHERE csrf_token_hash IS NULL;
ALTER TABLE sessions ALTER COLUMN csrf_token_hash SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sessions_csrf_token_hash_idx ON sessions (csrf_token_hash);

-- Tables used by earlier releases: CREATE IF NOT EXISTS makes this migration
-- work for a completely fresh install, while leaving populated tables intact.
CREATE TABLE IF NOT EXISTS workflows (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'workflow',
  version integer NOT NULL DEFAULT 1,
  definition jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS runs (
  id text PRIMARY KEY,
  workflow_id text NOT NULL,
  workflow_name text NOT NULL,
  workflow_version integer NOT NULL,
  workflow_snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb,
  error text,
  "trigger" text NOT NULL DEFAULT 'manual',
  rerun_of_run_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  duration_ms integer
);
CREATE TABLE IF NOT EXISTS step_runs (
  id text PRIMARY KEY,
  run_id text NOT NULL,
  step_id text NOT NULL,
  name text NOT NULL,
  type text NOT NULL,
  position integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempt integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 1,
  input jsonb,
  output jsonb,
  error jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  duration_ms integer,
  logs jsonb NOT NULL DEFAULT '[]'::jsonb,
  reused boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS outbox (
  id text PRIMARY KEY,
  run_id text NOT NULL,
  to_address text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE workflows ADD COLUMN IF NOT EXISTS tenant_id text NOT NULL DEFAULT 'tenant_default';
ALTER TABLE runs ADD COLUMN IF NOT EXISTS tenant_id text NOT NULL DEFAULT 'tenant_default';
ALTER TABLE step_runs ADD COLUMN IF NOT EXISTS tenant_id text NOT NULL DEFAULT 'tenant_default';
ALTER TABLE outbox ADD COLUMN IF NOT EXISTS tenant_id text NOT NULL DEFAULT 'tenant_default';

CREATE INDEX IF NOT EXISTS runs_workflow_idx ON runs (workflow_id);
CREATE INDEX IF NOT EXISTS runs_status_idx ON runs (status);
CREATE INDEX IF NOT EXISTS runs_created_idx ON runs (created_at);
CREATE INDEX IF NOT EXISTS step_runs_run_idx ON step_runs (run_id);
CREATE INDEX IF NOT EXISTS outbox_run_idx ON outbox (run_id);
CREATE INDEX IF NOT EXISTS workflows_tenant_created_idx ON workflows (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS runs_tenant_created_idx ON runs (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS runs_tenant_workflow_idx ON runs (tenant_id, workflow_id);
CREATE UNIQUE INDEX IF NOT EXISTS runs_tenant_id_id_idx ON runs (tenant_id, id);
CREATE INDEX IF NOT EXISTS step_runs_tenant_run_idx ON step_runs (tenant_id, run_id);
CREATE INDEX IF NOT EXISTS outbox_tenant_created_idx ON outbox (tenant_id, created_at);

INSERT INTO tenants (id, name) VALUES ('tenant_default', 'Default workspace') ON CONFLICT (id) DO NOTHING;

-- Guard against partial installs: add missing constraints without duplicating
-- those created inline on a fresh database, then validate existing rows.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memberships_user_fk' AND conrelid = 'memberships'::regclass) THEN
    ALTER TABLE memberships ADD CONSTRAINT memberships_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memberships_tenant_fk' AND conrelid = 'memberships'::regclass) THEN
    ALTER TABLE memberships ADD CONSTRAINT memberships_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memberships_role_check' AND conrelid = 'memberships'::regclass) THEN
    ALTER TABLE memberships ADD CONSTRAINT memberships_role_check CHECK (role IN ('admin', 'user')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sessions_user_fk' AND conrelid = 'sessions'::regclass) THEN
    ALTER TABLE sessions ADD CONSTRAINT sessions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sessions_tenant_fk' AND conrelid = 'sessions'::regclass) THEN
    ALTER TABLE sessions ADD CONSTRAINT sessions_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sessions_membership_fk' AND conrelid = 'sessions'::regclass) THEN
    ALTER TABLE sessions ADD CONSTRAINT sessions_membership_fk FOREIGN KEY (user_id, tenant_id) REFERENCES memberships(user_id, tenant_id) ON DELETE CASCADE NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workflows_tenant_fk' AND conrelid = 'workflows'::regclass) THEN
    ALTER TABLE workflows ADD CONSTRAINT workflows_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'runs_tenant_fk' AND conrelid = 'runs'::regclass) THEN
    ALTER TABLE runs ADD CONSTRAINT runs_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'step_runs_tenant_fk' AND conrelid = 'step_runs'::regclass) THEN
    ALTER TABLE step_runs ADD CONSTRAINT step_runs_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outbox_tenant_fk' AND conrelid = 'outbox'::regclass) THEN
    ALTER TABLE outbox ADD CONSTRAINT outbox_tenant_fk FOREIGN KEY (tenant_id) REFERENCES tenants(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'step_runs_run_tenant_fk' AND conrelid = 'step_runs'::regclass) THEN
    ALTER TABLE step_runs ADD CONSTRAINT step_runs_run_tenant_fk FOREIGN KEY (tenant_id, run_id) REFERENCES runs(tenant_id, id) ON DELETE CASCADE NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'outbox_run_tenant_fk' AND conrelid = 'outbox'::regclass) THEN
    ALTER TABLE outbox ADD CONSTRAINT outbox_run_tenant_fk FOREIGN KEY (tenant_id, run_id) REFERENCES runs(tenant_id, id) ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

ALTER TABLE memberships VALIDATE CONSTRAINT memberships_user_fk;
ALTER TABLE memberships VALIDATE CONSTRAINT memberships_tenant_fk;
ALTER TABLE memberships VALIDATE CONSTRAINT memberships_role_check;
ALTER TABLE sessions VALIDATE CONSTRAINT sessions_user_fk;
ALTER TABLE sessions VALIDATE CONSTRAINT sessions_tenant_fk;
ALTER TABLE sessions VALIDATE CONSTRAINT sessions_membership_fk;
ALTER TABLE workflows VALIDATE CONSTRAINT workflows_tenant_fk;
ALTER TABLE runs VALIDATE CONSTRAINT runs_tenant_fk;
ALTER TABLE step_runs VALIDATE CONSTRAINT step_runs_tenant_fk;
ALTER TABLE outbox VALIDATE CONSTRAINT outbox_tenant_fk;
ALTER TABLE step_runs VALIDATE CONSTRAINT step_runs_run_tenant_fk;
ALTER TABLE outbox VALIDATE CONSTRAINT outbox_run_tenant_fk;
COMMIT;
