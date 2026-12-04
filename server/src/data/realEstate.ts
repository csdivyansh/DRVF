/**
 * Realistic, deterministic real-estate demo dataset.
 *
 * Source A (Yardi Voyager — system of record) is generated first; downstream systems
 * (SAP RE-FX, FacilityOS, IoT CSV, Excel lease abstracts) are derived from it with
 * deliberately injected data-quality scenarios:
 *   • Missing property          (PRP-1007, PRP-1019 absent in SAP)
 *   • Extra record              (PRP-1099 only in SAP)
 *   • Mismatched area values    (properties / buildings / spaces)
 *   • Duplicate tenant          (TNT-1043 duplicated, TNT-1121 shares a tax id with TNT-1043)
 *   • Invalid lease dates       (end_date earlier than start_date)
 *   • Null / malformed values   (emails, year_built, out-of-range occupancy)
 */
import type { EntityName } from '@drvf/shared';

export type Row = Record<string, unknown>;
export type Dataset = Partial<Record<EntityName, Row[]>>;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261204);
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const round = (n: number, step = 1) => Math.round(n / step) * step;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const PROPERTY_NAMES = [
  'Harborview Commerce Center', 'Meridian Tower', 'Lakeside Business Park', 'Granite Point Plaza',
  'Silverline Corporate Campus', 'Oakridge Medical Pavilion', 'Union Square Lofts', 'Cedar Creek Logistics Hub',
  'Bayfront Innovation District', 'Summit Ridge Offices', 'Riverwalk Retail Commons', 'Northgate Industrial Estate',
  'Beacon Hill Residences', 'Crescent Bay Marina Center', 'Pinnacle Financial Tower', 'Westfield Data Campus',
  'Maple Grove Shopping Centre', 'Ironworks Creative Quarter', 'Highland Research Park', 'Sterling Exchange Building',
  'Aurora Life Sciences Center', 'Copperfield Distribution Park', 'Parkview Executive Suites', 'Grand Central Annex',
] as const;

const CITIES = [
  ['Seattle', 'WA'], ['Austin', 'TX'], ['Chicago', 'IL'], ['Denver', 'CO'], ['Boston', 'MA'],
  ['San Jose', 'CA'], ['Atlanta', 'GA'], ['Phoenix', 'AZ'], ['Charlotte', 'NC'], ['New York', 'NY'],
] as const;

const STREETS = ['Market St', 'Harbor Blvd', 'Innovation Way', 'Commerce Dr', 'Lakeshore Ave', 'Park Ave', 'Main St', 'Pine St', 'Mission Blvd', 'Elm Ct'];
const PROPERTY_TYPES = ['Office', 'Retail', 'Industrial', 'Mixed Use', 'Medical', 'Life Sciences'] as const;
const MANAGERS = ['a.morgan', 'j.patel', 'l.chen', 'r.okafor', 's.ivanova', 'm.garcia'];

const COMPANY_PREFIX = ['Apex', 'Blue', 'Nova', 'Quantum', 'Summit', 'Vertex', 'Bright', 'Evergreen', 'Atlas', 'Pioneer', 'Horizon', 'Cobalt', 'Lumen', 'Orbit', 'Keystone', 'Sterling', 'Northwind', 'Redwood', 'Silverline', 'Zenith'];
const COMPANY_SUFFIX = ['Analytics', 'Health', 'Logistics', 'Capital', 'Robotics', 'Foods', 'Labs', 'Media', 'Energy', 'Legal LLP', 'Software', 'Biotech', 'Consulting', 'Retail Group'];
const INDUSTRIES: Record<string, string> = {
  Analytics: 'Technology', Health: 'Healthcare', Logistics: 'Transportation', Capital: 'Financial Services',
  Robotics: 'Manufacturing', Foods: 'Consumer Goods', Labs: 'Life Sciences', Media: 'Media', Energy: 'Energy',
  'Legal LLP': 'Professional Services', Software: 'Technology', Biotech: 'Life Sciences', Consulting: 'Professional Services', 'Retail Group': 'Retail',
};
const FIRST = ['Olivia', 'Liam', 'Emma', 'Noah', 'Ava', 'Ethan', 'Sophia', 'Mason', 'Isabella', 'Lucas', 'Mia', 'Arjun', 'Priya', 'Chen', 'Fatima', 'Diego', 'Hannah', 'Kenji'];
const LAST = ['Johnson', 'Williams', 'Brown', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez', 'Sharma', 'Nguyen', 'Kim', 'Walker', 'Okafor', 'Rossi', 'Schmidt'];
const RATINGS = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B'];
const SPACE_TYPES = ['Office', 'Retail', 'Warehouse', 'Lab', 'Storage', 'Conference'];

/* ------------------------------------------------------------- Source A */
function generateSystemOfRecord(): Required<Dataset> {
  const properties: Row[] = PROPERTY_NAMES.map((name, i) => {
    const [city, state] = CITIES[i % CITIES.length];
    const area = round(int(85_000, 620_000), 500);
    return {
      property_id: `PRP-${1001 + i}`,
      name,
      address: `${int(100, 9800)} ${pick(STREETS)}`,
      city,
      state,
      property_type: PROPERTY_TYPES[i % PROPERTY_TYPES.length],
      total_area_sqft: area,
      year_built: int(1972, 2022),
      acquisition_date: iso(new Date(Date.UTC(int(2008, 2024), int(0, 11), int(1, 28)))),
      market_value: round(area * int(240, 910), 1000),
      manager_email: `${pick(MANAGERS)}@realtyco.com`,
    };
  });

  const buildings: Row[] = [];
  let bSeq = 2001;
  for (const p of properties) {
    const count = int(1, 4);
    const perBuilding = Number(p.total_area_sqft) / count;
    for (let b = 0; b < count; b++) {
      const gross = round(perBuilding * (0.92 + rand() * 0.08), 100);
      buildings.push({
        building_id: `BLD-${bSeq++}`,
        property_id: p.property_id,
        name: `${String(p.name).split(' ')[0]} ${['North', 'South', 'East', 'West'][b]} Tower`,
        floors: int(2, 38),
        gross_area_sqft: gross,
        rentable_area_sqft: round(gross * (0.82 + rand() * 0.1), 100),
        year_built: Number(p.year_built) + int(0, 4),
        energy_rating: pick(['LEED Platinum', 'LEED Gold', 'LEED Silver', 'Energy Star', 'Not Rated']),
      });
    }
  }

  const tenants: Row[] = [];
  const usedNames = new Set<string>();
  for (let i = 0; i < 120; i++) {
    let company = '';
    let suffix = '';
    do {
      suffix = pick(COMPANY_SUFFIX);
      company = `${pick(COMPANY_PREFIX)} ${suffix}`;
    } while (usedNames.has(company) && usedNames.size < 270);
    usedNames.add(company);
    const contactFirst = pick(FIRST);
    const contactLast = pick(LAST);
    const domain = company.toLowerCase().replace(/[^a-z]+/g, '');
    tenants.push({
      tenant_id: `TNT-${1001 + i}`,
      company_name: company,
      industry: INDUSTRIES[suffix] ?? 'Other',
      contact_name: `${contactFirst} ${contactLast}`,
      contact_email: `${contactFirst.toLowerCase()}.${contactLast.toLowerCase()}@${domain}.com`,
      phone: `+1-${int(200, 989)}-${int(200, 989)}-${String(int(0, 9999)).padStart(4, '0')}`,
      tax_id: `${int(10, 99)}-${String(int(1_000_000, 9_999_999))}`,
      credit_rating: pick(RATINGS),
    });
  }

  const spaces: Row[] = [];
  let sSeq = 3001;
  for (const b of buildings) {
    const count = int(4, 6);
    const per = Number(b.rentable_area_sqft) / count;
    for (let s = 0; s < count; s++) {
      const floor = int(1, Number(b.floors));
      const allocated = rand() > 0.22;
      spaces.push({
        space_id: `SPC-${sSeq++}`,
        building_id: b.building_id,
        floor,
        unit_number: `${floor}${String.fromCharCode(65 + s)}`,
        area_sqft: round(per * (0.85 + rand() * 0.3), 10),
        space_type: pick(SPACE_TYPES),
        allocated_to: allocated ? pick(tenants).tenant_id : null,
        allocation_pct: allocated ? pick([100, 100, 100, 75, 50]) : 0,
      });
    }
  }

  const buildingToProperty = new Map(buildings.map((b) => [b.building_id, b.property_id]));
  const leases: Row[] = [];
  let lSeq = 5001;
  for (const s of spaces) {
    if (!s.allocated_to) continue;
    const start = new Date(Date.UTC(int(2018, 2026), int(0, 11), 1));
    const end = new Date(start);
    end.setUTCFullYear(end.getUTCFullYear() + pick([3, 5, 7, 10]));
    end.setUTCDate(end.getUTCDate() - 1);
    leases.push({
      lease_id: `LSE-${lSeq++}`,
      tenant_id: s.allocated_to,
      property_id: buildingToProperty.get(String(s.building_id)),
      space_id: s.space_id,
      start_date: iso(start),
      end_date: iso(end),
      monthly_rent: round((Number(s.area_sqft) * int(28, 72)) / 12, 50),
      currency: 'USD',
      status: end.getTime() < Date.now() ? 'Expired' : start.getTime() > Date.now() ? 'Pending' : 'Active',
      escalation_pct: pick([2, 2.5, 3, 3.5, 4]),
    });
  }

  const occupancy: Row[] = [];
  let oSeq = 1;
  const now = new Date();
  for (const b of buildings) {
    const rentable = Number(b.rentable_area_sqft);
    let pct = 60 + rand() * 35;
    for (let m = 5; m >= 0; m--) {
      pct = Math.min(99, Math.max(45, pct + (rand() - 0.45) * 6));
      const occupied = round((rentable * pct) / 100, 10);
      occupancy.push({
        record_id: `OCC-${String(oSeq++).padStart(5, '0')}`,
        building_id: b.building_id,
        snapshot_date: iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1))),
        occupied_sqft: occupied,
        vacant_sqft: rentable - occupied,
        occupancy_pct: Math.round(pct * 10) / 10,
        headcount: Math.round(occupied / 165),
      });
    }
  }

  /* ---- Data-quality scenarios inside the system of record ---- */
  // Invalid lease dates: end_date precedes start_date
  for (const idx of [3, 27, 58, 101]) {
    const l = leases[idx];
    if (!l) continue;
    const start = new Date(String(l.start_date));
    l.end_date = iso(new Date(start.getTime() - int(30, 400) * 86_400_000));
  }
  // Negative rent (range check)
  if (leases[44]) leases[44].monthly_rent = -1250;
  // Duplicate tenant: exact duplicate row + a second record sharing a tax id
  const dup = tenants.find((t) => t.tenant_id === 'TNT-1043')!;
  tenants.push(clone(dup));
  tenants.push({ ...clone(dup), tenant_id: 'TNT-1121', company_name: `${dup.company_name} Inc.`, contact_email: 'billing@' + String(dup.contact_email).split('@')[1] });
  // Null & malformed values
  properties[11].manager_email = null;
  properties[17].manager_email = 'j.patel@realtyco';
  tenants[8].contact_email = null;
  tenants[64].contact_email = 'accounts(at)orbitmedia.com';
  tenants[90].tax_id = null;
  properties[5].year_built = '19A8';
  // Out-of-range occupancy
  occupancy[14].occupancy_pct = 104.6;
  occupancy[203].occupancy_pct = -3;

  return { properties, buildings, tenants, leases, spaces, occupancy };
}

/* ------------------------------------------------------- Derived sources */
export interface SourceDatasets {
  yardi: Required<Dataset>;
  sap: Dataset;
  facility: Dataset;
  sensors: Dataset;
  excel: Dataset;
}

export function buildDemoDatasets(): SourceDatasets {
  const yardi = generateSystemOfRecord();

  // SAP RE-FX finance ledger (SQL Server)
  const sapProps = clone(yardi.properties).filter((p) => !['PRP-1007', 'PRP-1019'].includes(String(p.property_id)));
  for (const id of ['PRP-1003', 'PRP-1012', 'PRP-1021']) {
    const p = sapProps.find((x) => x.property_id === id);
    if (p) p.total_area_sqft = Number(p.total_area_sqft) + pick([-12_400, 8_750, 15_200]);
  }
  const p9 = sapProps.find((x) => x.property_id === 'PRP-1009');
  if (p9) p9.market_value = Number(p9.market_value) * 1.08;
  const p15 = sapProps.find((x) => x.property_id === 'PRP-1015');
  if (p15) p15.name = String(p15.name).toUpperCase();
  sapProps.push({
    property_id: 'PRP-1099', name: 'Eastgate Business Annex', address: '410 Commerce Dr', city: 'Austin', state: 'TX',
    property_type: 'Office', total_area_sqft: 64_500, year_built: 2004, acquisition_date: '2025-09-15',
    market_value: 21_930_000, manager_email: 'r.okafor@realtyco.com',
  });

  const sapBuildings = clone(yardi.buildings).filter((_, i) => i !== 9);
  for (const i of [2, 7, 13, 22, 31]) {
    if (sapBuildings[i]) sapBuildings[i].rentable_area_sqft = Number(sapBuildings[i].rentable_area_sqft) + pick([-2_300, 1_850, 4_100, -900]);
  }

  const sapTenants = clone(yardi.tenants).filter((t) => t.tenant_id !== 'TNT-1121');
  // Remove the exact duplicate from SOR copy, then inject an independent duplicate in SAP
  const seen = new Set<string>();
  const dedupedSap = sapTenants.filter((t) => (seen.has(String(t.tenant_id)) ? false : (seen.add(String(t.tenant_id)), true)));
  dedupedSap.push(clone(dedupedSap.find((t) => t.tenant_id === 'TNT-1077')!));
  for (const i of [12, 33, 71]) if (dedupedSap[i]) dedupedSap[i].credit_rating = 'CCC';
  if (dedupedSap[20]) dedupedSap[20].company_name = String(dedupedSap[20].company_name).toLowerCase();

  const sapLeases = clone(yardi.leases).filter((_, i) => ![12, 66, 140].includes(i));
  for (const i of [5, 19, 48, 77, 110]) {
    if (sapLeases[i]) sapLeases[i].monthly_rent = Number(sapLeases[i].monthly_rent) + pick([-350, 500, 1_200]);
  }
  for (const i of [9, 88]) if (sapLeases[i]) sapLeases[i].end_date = '2031-12-31';

  // FacilityOS space planning (MySQL)
  const facilitySpaces = clone(yardi.spaces).filter((_, i) => i % 41 !== 7);
  for (const i of [4, 18, 52, 97, 150, 201]) {
    if (facilitySpaces[i]) facilitySpaces[i].area_sqft = Number(facilitySpaces[i].area_sqft) + pick([-480, 320, 1_150]);
  }
  for (const i of [30, 61]) if (facilitySpaces[i]) facilitySpaces[i].allocation_pct = 125;
  facilitySpaces.push({ space_id: 'SPC-9001', building_id: 'BLD-2004', floor: 3, unit_number: '3Z', area_sqft: 2_400, space_type: 'Office', allocated_to: null, allocation_pct: 0 });

  // IoT occupancy CSV
  const sensors = clone(yardi.occupancy).map((o, i) =>
    i % 17 === 3 ? { ...o, occupancy_pct: Math.round((Number(o.occupancy_pct) + 6.4) * 10) / 10 } : o,
  );

  // Excel lease abstracts (full abstraction with manual-entry errors)
  const excelLeases = clone(yardi.leases);
  for (const i of [6, 33, 71]) if (excelLeases[i]) excelLeases[i].start_date = '2024-02-30';
  excelLeases.push(clone(excelLeases[10]));

  return {
    yardi,
    sap: { properties: sapProps, buildings: sapBuildings, tenants: dedupedSap, leases: sapLeases },
    facility: { spaces: facilitySpaces, buildings: clone(yardi.buildings) },
    sensors: { occupancy: sensors },
    excel: { leases: excelLeases },
  };
}
