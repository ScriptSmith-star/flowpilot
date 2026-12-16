-- Schema at the pre-auth/pre-tenant baseline commit. Used only by the isolated
-- PostgreSQL migration integration test.
CREATE TABLE workflows (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'workflow',
  version integer NOT NULL DEFAULT 1,
  definition jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE runs (
  id text PRIMARY KEY,
  workflow_id text NOT NULL,
  workflow_name text NOT NULL,
  workflow_version integer NOT NULL,
  workflow_snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb,
  error text,
  trigger text NOT NULL DEFAULT 'manual',
  rerun_of_run_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  duration_ms integer
);
CREATE TABLE step_runs (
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
CREATE TABLE outbox (
  id text PRIMARY KEY,
  run_id text NOT NULL,
  to_address text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO workflows (id, name, definition)
VALUES ('legacy-wf', 'Legacy workflow', '{"inputs":[],"steps":[{"id":"log","name":"Log","type":"log","config":{"message":"preserve"}}],"output":{}}');
INSERT INTO runs (id, workflow_id, workflow_name, workflow_version, workflow_snapshot, status, input, output, duration_ms)
VALUES ('legacy-run', 'legacy-wf', 'Legacy workflow', 7, '{"name":"Legacy workflow","description":"","icon":"workflow","inputs":[],"steps":[{"id":"log","name":"Log","type":"log","config":{"message":"preserve"}}],"output":{}}', 'success', '{"from":"old-db"}', '{"ok":true}', 123);
INSERT INTO step_runs (id, run_id, step_id, name, type, position, status, attempt, max_attempts, output, logs)
VALUES ('legacy-step', 'legacy-run', 'log', 'Log', 'log', 0, 'success', 1, 1, '{"logged":true}', '[]');
INSERT INTO outbox (id, run_id, to_address, subject, body)
VALUES ('legacy-message', 'legacy-run', 'legacy@example.test', 'Old message', 'preserve me');
