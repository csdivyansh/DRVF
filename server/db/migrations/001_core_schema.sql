-- =============================================================================
-- DRVF — 001 Core framework schema
-- =============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Enumerations ----------------------------------------------------------------
CREATE TYPE user_role          AS ENUM ('admin', 'data_steward', 'analyst', 'viewer');
CREATE TYPE data_source_type   AS ENUM ('sqlserver', 'postgresql', 'mysql', 'csv', 'excel');
CREATE TYPE connection_status  AS ENUM ('connected', 'disconnected', 'error', 'untested');
CREATE TYPE entity_name        AS ENUM ('properties', 'buildings', 'tenants', 'leases', 'spaces', 'occupancy');
CREATE TYPE rule_type          AS ENUM ('null_check', 'duplicate_check', 'data_type_check', 'range_check', 'regex', 'custom_sql');
CREATE TYPE severity_level     AS ENUM ('critical', 'high', 'medium', 'low');
CREATE TYPE execution_status   AS ENUM ('passed', 'failed', 'error');
CREATE TYPE job_status         AS ENUM ('draft', 'running', 'completed', 'failed');
CREATE TYPE job_schedule       AS ENUM ('manual', 'hourly', 'daily', 'weekly');
CREATE TYPE discrepancy_type   AS ENUM ('missing', 'extra', 'mismatch', 'duplicate');
CREATE TYPE issue_status       AS ENUM ('open', 'in_progress', 'resolved', 'dismissed');
CREATE TYPE issue_origin       AS ENUM ('validation', 'reconciliation');

-- Identity --------------------------------------------------------------------
CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  name           TEXT        NOT NULL,
  email          TEXT        NOT NULL,
  password_hash  TEXT        NOT NULL,
  role           user_role   NOT NULL DEFAULT 'analyst',
  title          TEXT,
  avatar_color   TEXT,
  is_active      BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_users_email ON users (lower(email));

-- Data sources ----------------------------------------------------------------
CREATE TABLE data_sources (
  id                 TEXT PRIMARY KEY,
  name               TEXT              NOT NULL,
  type               data_source_type  NOT NULL,
  description        TEXT              NOT NULL DEFAULT '',
  host               TEXT,
  port               INTEGER CHECK (port BETWEEN 1 AND 65535),
  database_name      TEXT,
  username           TEXT,
  password_encrypted BYTEA,                         -- pgp_sym_encrypt(password, app key)
  schema_name        TEXT,
  file_name          TEXT,
  file_size          BIGINT,
  status             connection_status NOT NULL DEFAULT 'untested',
  entities           entity_name[]     NOT NULL DEFAULT '{}',
  record_count       BIGINT            NOT NULL DEFAULT 0,
  last_synced_at     TIMESTAMPTZ,
  last_tested_at     TIMESTAMPTZ,
  created_at         TIMESTAMPTZ       NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ       NOT NULL DEFAULT now(),
  CONSTRAINT uq_data_sources_name UNIQUE (name),
  CONSTRAINT ck_connection_fields CHECK (
    type IN ('csv', 'excel') OR (host IS NOT NULL AND database_name IS NOT NULL)
  )
);

-- Staged records pulled/uploaded from each source (schema-on-read)
CREATE TABLE source_records (
  id             BIGSERIAL PRIMARY KEY,
  data_source_id TEXT        NOT NULL REFERENCES data_sources (id) ON DELETE CASCADE,
  entity         entity_name NOT NULL,
  record_key     TEXT,
  payload        JSONB       NOT NULL,
  loaded_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_source_records_lookup ON source_records (data_source_id, entity, record_key);
CREATE INDEX ix_source_records_payload ON source_records USING GIN (payload jsonb_path_ops);

-- Validation rules ------------------------------------------------------------
CREATE TABLE validation_rules (
  id               TEXT PRIMARY KEY,
  name             TEXT             NOT NULL,
  description      TEXT             NOT NULL DEFAULT '',
  type             rule_type        NOT NULL,
  data_source_id   TEXT             NOT NULL REFERENCES data_sources (id) ON DELETE CASCADE,
  entity           entity_name      NOT NULL,
  field            TEXT             NOT NULL,
  config           JSONB            NOT NULL DEFAULT '{}'::jsonb,  -- {min,max,pattern,dataType,sql,compositeFields}
  severity         severity_level   NOT NULL DEFAULT 'medium',
  enabled          BOOLEAN          NOT NULL DEFAULT TRUE,
  created_by       TEXT,
  last_run_at      TIMESTAMPTZ,
  last_status      execution_status,
  last_failed_count INTEGER,
  created_at       TIMESTAMPTZ      NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ      NOT NULL DEFAULT now()
);
CREATE INDEX ix_rules_source ON validation_rules (data_source_id, entity);

CREATE TABLE rule_executions (
  id               TEXT PRIMARY KEY,
  rule_id          TEXT             NOT NULL REFERENCES validation_rules (id) ON DELETE CASCADE,
  rule_name        TEXT             NOT NULL,
  rule_type        rule_type        NOT NULL,
  data_source_id   TEXT             NOT NULL,
  entity           entity_name      NOT NULL,
  severity         severity_level   NOT NULL,
  status           execution_status NOT NULL,
  records_scanned  INTEGER          NOT NULL DEFAULT 0,
  failed_records   INTEGER          NOT NULL DEFAULT 0,
  duration_ms      INTEGER          NOT NULL DEFAULT 0,
  executed_at      TIMESTAMPTZ      NOT NULL DEFAULT now(),
  executed_by      TEXT             NOT NULL,
  samples          JSONB            NOT NULL DEFAULT '[]'::jsonb,
  error_message    TEXT
);
CREATE INDEX ix_rule_exec_rule_time ON rule_executions (rule_id, executed_at DESC);
CREATE INDEX ix_rule_exec_time ON rule_executions (executed_at DESC);

-- Reconciliation --------------------------------------------------------------
CREATE TABLE reconciliation_jobs (
  id             TEXT PRIMARY KEY,
  name           TEXT         NOT NULL,
  description    TEXT         NOT NULL DEFAULT '',
  source_a_id    TEXT         NOT NULL REFERENCES data_sources (id),
  source_b_id    TEXT         NOT NULL REFERENCES data_sources (id),
  entity         entity_name  NOT NULL,
  key_fields     TEXT[]       NOT NULL,
  status         job_status   NOT NULL DEFAULT 'draft',
  schedule       job_schedule NOT NULL DEFAULT 'manual',
  created_by     TEXT,
  last_run_at    TIMESTAMPTZ,
  last_summary   JSONB,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT ck_distinct_sources CHECK (source_a_id <> source_b_id)
);

CREATE TABLE job_field_mappings (
  id               BIGSERIAL PRIMARY KEY,
  job_id           TEXT    NOT NULL REFERENCES reconciliation_jobs (id) ON DELETE CASCADE,
  position         INTEGER NOT NULL,
  source_field     TEXT    NOT NULL,
  target_field     TEXT    NOT NULL,
  compare          BOOLEAN NOT NULL DEFAULT TRUE,
  tolerance        NUMERIC(18, 4),
  case_insensitive BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT uq_mapping UNIQUE (job_id, source_field)
);

CREATE TABLE reconciliation_runs (
  id            TEXT PRIMARY KEY,
  job_id        TEXT        NOT NULL REFERENCES reconciliation_jobs (id) ON DELETE CASCADE,
  status        job_status  NOT NULL,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  duration_ms   INTEGER     NOT NULL DEFAULT 0,
  total_a       INTEGER     NOT NULL DEFAULT 0,
  total_b       INTEGER     NOT NULL DEFAULT 0,
  matched       INTEGER     NOT NULL DEFAULT 0,
  missing       INTEGER     NOT NULL DEFAULT 0,
  extra         INTEGER     NOT NULL DEFAULT 0,
  mismatched    INTEGER     NOT NULL DEFAULT 0,
  duplicates    INTEGER     NOT NULL DEFAULT 0,
  match_rate    NUMERIC(5, 2) NOT NULL DEFAULT 0,
  field_breakdown JSONB     NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX ix_runs_job_time ON reconciliation_runs (job_id, started_at DESC);

CREATE TABLE discrepancies (
  id          TEXT PRIMARY KEY,
  run_id      TEXT             NOT NULL REFERENCES reconciliation_runs (id) ON DELETE CASCADE,
  type        discrepancy_type NOT NULL,
  record_key  TEXT             NOT NULL,
  field       TEXT,
  value_a     JSONB,
  value_b     JSONB,
  side        CHAR(1) CHECK (side IN ('A', 'B')),
  description TEXT             NOT NULL
);
CREATE INDEX ix_discrepancies_run ON discrepancies (run_id, type);

-- Exception management --------------------------------------------------------
CREATE TABLE exception_issues (
  id             TEXT PRIMARY KEY,
  code           TEXT           NOT NULL UNIQUE,
  title          TEXT           NOT NULL,
  description    TEXT           NOT NULL,
  origin         issue_origin   NOT NULL,
  severity       severity_level NOT NULL,
  status         issue_status   NOT NULL DEFAULT 'open',
  entity         entity_name    NOT NULL,
  record_key     TEXT           NOT NULL,
  data_source_id TEXT           REFERENCES data_sources (id) ON DELETE SET NULL,
  rule_id        TEXT           REFERENCES validation_rules (id) ON DELETE SET NULL,
  job_id         TEXT           REFERENCES reconciliation_jobs (id) ON DELETE SET NULL,
  assignee_id    TEXT           REFERENCES users (id) ON DELETE SET NULL,
  resolution     TEXT,
  due_at         TIMESTAMPTZ,
  resolved_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT ck_resolution CHECK (status NOT IN ('resolved', 'dismissed') OR resolution IS NOT NULL)
);
CREATE INDEX ix_issues_status_sev ON exception_issues (status, severity);
CREATE INDEX ix_issues_assignee ON exception_issues (assignee_id) WHERE status IN ('open', 'in_progress');

CREATE TABLE audit_log (
  id          TEXT PRIMARY KEY,
  entity_type TEXT        NOT NULL CHECK (entity_type IN ('issue', 'rule', 'data_source', 'job', 'settings', 'auth')),
  entity_id   TEXT        NOT NULL,
  action      TEXT        NOT NULL,
  actor_id    TEXT        NOT NULL,
  actor_name  TEXT        NOT NULL,
  details     TEXT        NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_audit_entity ON audit_log (entity_type, entity_id, created_at DESC);
CREATE INDEX ix_audit_time ON audit_log (created_at DESC);

-- Settings (single row) -------------------------------------------------------
CREATE TABLE app_settings (
  id         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  settings   JSONB       NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Keep updated_at fresh -------------------------------------------------------
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_touch    BEFORE UPDATE ON users               FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_sources_touch  BEFORE UPDATE ON data_sources        FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_rules_touch    BEFORE UPDATE ON validation_rules    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_jobs_touch     BEFORE UPDATE ON reconciliation_jobs FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_issues_touch   BEFORE UPDATE ON exception_issues    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
