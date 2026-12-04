import type { AuditEntry } from '@drvf/shared';
import { db } from '../data/store.js';
import { newId } from '../utils/helpers.js';

export interface Actor {
  id: string;
  name: string;
}

export const SYSTEM_ACTOR: Actor = { id: 'system', name: 'DRVF Scheduler' };

export function recordAudit(
  entityType: AuditEntry['entityType'],
  entityId: string,
  action: string,
  actor: Actor,
  details: string,
  timestamp = new Date().toISOString(),
): AuditEntry {
  const entry: AuditEntry = { id: newId('aud'), entityType, entityId, action, actorId: actor.id, actorName: actor.name, details, timestamp };
  db.audit.push(entry);
  return entry;
}

export const auditFor = (entityId: string) =>
  db.audit.filter((a) => a.entityId === entityId).sort((a, b) => b.timestamp.localeCompare(a.timestamp));

export const recentAudit = (limit = 15) =>
  [...db.audit].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, limit);
