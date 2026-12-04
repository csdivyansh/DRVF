-- =============================================================================
-- DRVF — 002 Real-estate reference domain (normalized model of the demo dataset)
-- Used as the canonical "system of record" shape for the Yardi Voyager source.
-- =============================================================================
CREATE SCHEMA IF NOT EXISTS realestate;

CREATE TABLE realestate.properties (
  property_id       TEXT PRIMARY KEY,
  name              TEXT          NOT NULL,
  address           TEXT          NOT NULL,
  city              TEXT          NOT NULL,
  state             CHAR(2)       NOT NULL,
  property_type     TEXT          NOT NULL,
  total_area_sqft   NUMERIC(12, 2) NOT NULL CHECK (total_area_sqft > 0),
  year_built        TEXT,         -- kept as TEXT to stage dirty values (e.g. '19A8') for validation
  acquisition_date  DATE,
  market_value      NUMERIC(16, 2),
  manager_email     TEXT
);

CREATE TABLE realestate.buildings (
  building_id         TEXT PRIMARY KEY,
  property_id         TEXT NOT NULL REFERENCES realestate.properties (property_id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  floors              INTEGER NOT NULL CHECK (floors > 0),
  gross_area_sqft     NUMERIC(12, 2) NOT NULL,
  rentable_area_sqft  NUMERIC(12, 2) NOT NULL,
  year_built          INTEGER,
  energy_rating       TEXT
);
CREATE INDEX ix_buildings_property ON realestate.buildings (property_id);

-- No PK on tenant_id: the demo intentionally contains a duplicated tenant row
CREATE TABLE realestate.tenants (
  row_id          BIGSERIAL PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  company_name    TEXT NOT NULL,
  industry        TEXT,
  contact_name    TEXT,
  contact_email   TEXT,
  phone           TEXT,
  tax_id          TEXT,
  credit_rating   TEXT
);
CREATE INDEX ix_tenants_tenant_id ON realestate.tenants (tenant_id);
CREATE INDEX ix_tenants_tax_id ON realestate.tenants (tax_id);

CREATE TABLE realestate.spaces (
  space_id        TEXT PRIMARY KEY,
  building_id     TEXT NOT NULL REFERENCES realestate.buildings (building_id) ON DELETE CASCADE,
  floor           INTEGER NOT NULL,
  unit_number     TEXT NOT NULL,
  area_sqft       NUMERIC(10, 2) NOT NULL,
  space_type      TEXT NOT NULL,
  allocated_to    TEXT,
  allocation_pct  NUMERIC(5, 2) NOT NULL DEFAULT 0
);

-- Space allocation as a first-class relation (tenant ↔ space, time-bound)
CREATE TABLE realestate.space_allocations (
  id              BIGSERIAL PRIMARY KEY,
  space_id        TEXT NOT NULL REFERENCES realestate.spaces (space_id) ON DELETE CASCADE,
  tenant_id       TEXT NOT NULL,
  allocation_pct  NUMERIC(5, 2) NOT NULL,
  effective_from  DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to    DATE
);

-- No date CHECK constraint: invalid lease dates are a validation scenario
CREATE TABLE realestate.lease_agreements (
  lease_id        TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  property_id     TEXT NOT NULL REFERENCES realestate.properties (property_id),
  space_id        TEXT REFERENCES realestate.spaces (space_id),
  start_date      DATE NOT NULL,
  end_date        DATE NOT NULL,
  monthly_rent    NUMERIC(14, 2) NOT NULL,
  currency        CHAR(3) NOT NULL DEFAULT 'USD',
  status          TEXT NOT NULL,
  escalation_pct  NUMERIC(5, 2)
);
CREATE INDEX ix_leases_tenant ON realestate.lease_agreements (tenant_id);

CREATE TABLE realestate.occupancy_snapshots (
  record_id       TEXT PRIMARY KEY,
  building_id     TEXT NOT NULL REFERENCES realestate.buildings (building_id) ON DELETE CASCADE,
  snapshot_date   DATE NOT NULL,
  occupied_sqft   NUMERIC(12, 2) NOT NULL,
  vacant_sqft     NUMERIC(12, 2) NOT NULL,
  occupancy_pct   NUMERIC(6, 2) NOT NULL,
  headcount       INTEGER
);
CREATE INDEX ix_occupancy_building_date ON realestate.occupancy_snapshots (building_id, snapshot_date);

-- Convenience view used by the "lease end after start" custom SQL rule
CREATE VIEW realestate.v_invalid_lease_dates AS
  SELECT * FROM realestate.lease_agreements WHERE end_date < start_date;
