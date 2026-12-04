import type { DataType, FailedRecordSample, RuleExecution, ValidationRule } from '@drvf/shared';
import { ENTITY_KEYS } from '@drvf/shared';
import type { Row } from '../data/realEstate.js';
import { isBlank, isValidIsoDate, newId, toNumber } from '../utils/helpers.js';

const MAX_SAMPLES = 50;

export interface RuleOutcome {
  recordsScanned: number;
  failedRecords: number;
  samples: FailedRecordSample[];
}

/* ------------------------------------------------- Mini SQL WHERE evaluator */
type Operand = { kind: 'field'; name: string } | { kind: 'literal'; value: string | number | null };
type Condition =
  | { kind: 'cmp'; left: Operand; op: string; right: Operand }
  | { kind: 'null'; field: string; negate: boolean };

function parseOperand(token: string): Operand {
  const t = token.trim();
  if (/^'.*'$/.test(t)) return { kind: 'literal', value: t.slice(1, -1) };
  if (/^-?\d+(\.\d+)?$/.test(t)) return { kind: 'literal', value: Number(t) };
  if (/^null$/i.test(t)) return { kind: 'literal', value: null };
  if (/^[a-z_][a-z0-9_]*$/i.test(t)) return { kind: 'field', name: t };
  throw new Error(`Unsupported operand "${t}"`);
}

/**
 * Parses the WHERE clause of a custom SQL rule into OR-of-AND conditions.
 * Rows matching the predicate are considered violations. Against a live database
 * the statement is pushed down verbatim; the in-memory engine supports the
 * common subset: comparisons (=, <>, !=, <, <=, >, >=), IS [NOT] NULL, AND / OR.
 */
export function compileSqlPredicate(sql: string): (row: Row) => boolean {
  const match = /\bwhere\b([\s\S]+)$/i.exec(sql.trim().replace(/;\s*$/, ''));
  if (!match) throw new Error('Custom SQL must contain a WHERE clause that selects invalid rows');
  const clause = match[1].replace(/\b(order\s+by|limit|group\s+by)\b[\s\S]*$/i, '').trim();

  const groups: Condition[][] = clause.split(/\s+or\s+/i).map((grp) =>
    grp.split(/\s+and\s+/i).map((raw): Condition => {
      const c = raw.trim().replace(/^\(+|\)+$/g, '');
      const nullMatch = /^([a-z_][a-z0-9_]*)\s+is\s+(not\s+)?null$/i.exec(c);
      if (nullMatch) return { kind: 'null', field: nullMatch[1], negate: Boolean(nullMatch[2]) };
      const cmp = /^(.+?)\s*(<=|>=|<>|!=|=|<|>)\s*(.+)$/.exec(c);
      if (!cmp) throw new Error(`Cannot parse condition "${c}"`);
      return { kind: 'cmp', left: parseOperand(cmp[1]), op: cmp[2], right: parseOperand(cmp[3]) };
    }),
  );

  const resolve = (o: Operand, row: Row) => (o.kind === 'field' ? row[o.name] : o.value);
  const compare = (a: unknown, op: string, b: unknown) => {
    if (a === null || a === undefined || b === null || b === undefined) return false;
    const na = toNumber(a);
    const nb = toNumber(b);
    const [x, y] = na !== null && nb !== null ? [na, nb] : [String(a), String(b)];
    switch (op) {
      case '=': return x === y;
      case '<>':
      case '!=': return x !== y;
      case '<': return x < y;
      case '<=': return x <= y;
      case '>': return x > y;
      case '>=': return x >= y;
      default: return false;
    }
  };

  return (row) =>
    groups.some((conds) =>
      conds.every((c) =>
        c.kind === 'null'
          ? c.negate !== isBlank(row[c.field])
          : compare(resolve(c.left, row), c.op, resolve(c.right, row)),
      ),
    );
}

/* ---------------------------------------------------------- Type checking */
function matchesType(value: unknown, type: DataType): boolean {
  switch (type) {
    case 'string': return typeof value === 'string';
    case 'integer': { const n = toNumber(value); return n !== null && Number.isInteger(n); }
    case 'decimal': return toNumber(value) !== null;
    case 'date': return isValidIsoDate(value);
    case 'boolean': return typeof value === 'boolean' || value === 'true' || value === 'false';
    case 'email': return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(value);
    default: return true;
  }
}

/* -------------------------------------------------------------- Executor */
export function evaluateRule(rule: ValidationRule, rows: Row[]): RuleOutcome {
  const keyField = ENTITY_KEYS[rule.entity];
  const samples: FailedRecordSample[] = [];
  let failed = 0;
  const fail = (row: Row, reason: string, field = rule.field) => {
    failed++;
    if (samples.length < MAX_SAMPLES) {
      samples.push({ recordKey: String(row[keyField] ?? '—'), field, value: row[field] ?? null, reason });
    }
  };

  switch (rule.type) {
    case 'null_check':
      rows.forEach((r) => isBlank(r[rule.field]) && fail(r, `${rule.field} is null or empty`));
      break;

    case 'duplicate_check': {
      const fields = [rule.field, ...(rule.config.compositeFields ?? [])];
      const groups = new Map<string, Row[]>();
      for (const r of rows) {
        if (fields.some((f) => isBlank(r[f]))) continue;
        const k = fields.map((f) => String(r[f]).toLowerCase()).join('␟');
        groups.set(k, [...(groups.get(k) ?? []), r]);
      }
      for (const [, grp] of groups) {
        if (grp.length > 1) grp.slice(1).forEach((r) => fail(r, `Duplicate ${fields.join(' + ')} (${grp.length} occurrences)`));
      }
      break;
    }

    case 'data_type_check': {
      const t = rule.config.dataType ?? 'string';
      rows.forEach((r) => !isBlank(r[rule.field]) && !matchesType(r[rule.field], t) && fail(r, `Expected ${t}`));
      break;
    }

    case 'range_check': {
      const { min, max } = rule.config;
      rows.forEach((r) => {
        if (isBlank(r[rule.field])) return;
        const n = toNumber(r[rule.field]);
        if (n === null) fail(r, 'Not numeric');
        else if (min !== undefined && n < min) fail(r, `Below minimum ${min}`);
        else if (max !== undefined && n > max) fail(r, `Above maximum ${max}`);
      });
      break;
    }

    case 'regex': {
      const re = new RegExp(rule.config.pattern ?? '.*');
      rows.forEach((r) => !isBlank(r[rule.field]) && !re.test(String(r[rule.field])) && fail(r, `Does not match /${re.source}/`));
      break;
    }

    case 'custom_sql': {
      const predicate = compileSqlPredicate(rule.config.sql ?? '');
      rows.forEach((r) => predicate(r) && fail(r, 'Matched custom SQL violation predicate'));
      break;
    }
  }

  return { recordsScanned: rows.length, failedRecords: failed, samples };
}

export function executeRule(rule: ValidationRule, rows: Row[] | undefined, executedBy: string, at = new Date()): RuleExecution {
  const started = performance.now();
  const base = {
    id: newId('exe'),
    ruleId: rule.id,
    ruleName: rule.name,
    ruleType: rule.type,
    dataSourceId: rule.dataSourceId,
    entity: rule.entity,
    severity: rule.severity,
    executedAt: at.toISOString(),
    executedBy,
  };
  try {
    if (!rows) throw new Error(`Entity "${rule.entity}" is not available on the selected data source`);
    const outcome = evaluateRule(rule, rows);
    return {
      ...base,
      ...outcome,
      status: outcome.failedRecords > 0 ? 'failed' : 'passed',
      durationMs: Math.max(1, Math.round(performance.now() - started + rows.length * 0.35)),
    };
  } catch (err) {
    return {
      ...base,
      status: 'error',
      recordsScanned: rows?.length ?? 0,
      failedRecords: 0,
      samples: [],
      durationMs: Math.round(performance.now() - started),
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}
