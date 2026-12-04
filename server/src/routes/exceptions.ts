import { Router } from 'express';
import { z } from 'zod';
import type { ExceptionIssue, IssueStatus, Paginated } from '@drvf/shared';
import { db } from '../data/store.js';
import { actorOf, asyncHandler, HttpError, notFound, parseBody } from '../middleware/http.js';
import { auditFor, recordAudit } from '../services/auditService.js';
import { nowIso } from '../utils/helpers.js';

const router = Router();

const STATUS_LABEL: Record<IssueStatus, string> = { open: 'Open', in_progress: 'In Progress', resolved: 'Resolved', dismissed: 'Dismissed' };
const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;

const findIssue = (id: string) => {
  const i = db.issues.find((x) => x.id === id || x.code === id);
  if (!i) throw notFound('Issue');
  return i;
};

router.get('/', (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(q.pageSize) || 15));
  const search = q.search?.toLowerCase().trim();

  let items = db.issues.filter((i) =>
    (!q.status || q.status === 'all' || (q.status === 'active' ? i.status === 'open' || i.status === 'in_progress' : i.status === q.status)) &&
    (!q.severity || q.severity === 'all' || i.severity === q.severity) &&
    (!q.origin || q.origin === 'all' || i.origin === q.origin) &&
    (!q.assigneeId || q.assigneeId === 'all' || (q.assigneeId === 'unassigned' ? !i.assigneeId : i.assigneeId === q.assigneeId)) &&
    (!search || [i.code, i.title, i.recordKey, i.description].some((v) => v.toLowerCase().includes(search))),
  );

  const sort = q.sort ?? 'newest';
  items = items.sort((a, b) =>
    sort === 'severity'
      ? SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.createdAt.localeCompare(a.createdAt)
      : sort === 'oldest'
        ? a.createdAt.localeCompare(b.createdAt)
        : b.createdAt.localeCompare(a.createdAt),
  );

  const result: Paginated<ExceptionIssue> & { counts: Record<string, number> } = {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    pageSize,
    counts: {
      open: db.issues.filter((i) => i.status === 'open').length,
      in_progress: db.issues.filter((i) => i.status === 'in_progress').length,
      resolved: db.issues.filter((i) => i.status === 'resolved').length,
      critical: db.issues.filter((i) => i.severity === 'critical' && i.status !== 'resolved' && i.status !== 'dismissed').length,
    },
  };
  res.json(result);
});

router.get('/:id', (req, res) => {
  const issue = findIssue(req.params.id);
  res.json({ issue, audit: auditFor(issue.id) });
});

router.patch('/:id/assign', asyncHandler((req, res) => {
  const issue = findIssue(req.params.id);
  const { assigneeId } = parseBody(z.object({ assigneeId: z.string().nullable() }), req.body);
  const user = assigneeId ? db.users.find((u) => u.id === assigneeId) : undefined;
  if (assigneeId && !user) throw new HttpError(400, 'Unknown assignee');
  issue.assigneeId = user?.id;
  issue.updatedAt = nowIso();
  recordAudit('issue', issue.id, 'assigned', actorOf(req), user ? `Assigned to ${user.name}` : 'Unassigned');
  res.json(issue);
}));

router.patch('/:id/status', asyncHandler((req, res) => {
  const issue = findIssue(req.params.id);
  const { status, note } = parseBody(
    z.object({ status: z.enum(['open', 'in_progress', 'resolved', 'dismissed']), note: z.string().max(1000).optional() }),
    req.body,
  );
  if ((status === 'resolved' || status === 'dismissed') && !note?.trim()) throw new HttpError(400, 'A resolution note is required');
  const prev = issue.status;
  issue.status = status;
  issue.updatedAt = nowIso();
  if (status === 'resolved' || status === 'dismissed') {
    issue.resolution = note;
    issue.resolvedAt = issue.updatedAt;
  } else {
    issue.resolution = undefined;
    issue.resolvedAt = undefined;
  }
  recordAudit('issue', issue.id, status === 'resolved' ? 'resolved' : 'status_changed', actorOf(req),
    status === 'resolved' ? note! : `Status changed from ${STATUS_LABEL[prev]} to ${STATUS_LABEL[status]}${note ? ` — ${note}` : ''}`);
  res.json(issue);
}));

router.patch('/:id/severity', asyncHandler((req, res) => {
  const issue = findIssue(req.params.id);
  const { severity } = parseBody(z.object({ severity: z.enum(['critical', 'high', 'medium', 'low']) }), req.body);
  recordAudit('issue', issue.id, 'severity_changed', actorOf(req), `Severity changed from ${issue.severity} to ${severity}`);
  issue.severity = severity;
  issue.updatedAt = nowIso();
  res.json(issue);
}));

router.post('/:id/comments', asyncHandler((req, res) => {
  const issue = findIssue(req.params.id);
  const { comment } = parseBody(z.object({ comment: z.string().trim().min(1).max(1000) }), req.body);
  const entry = recordAudit('issue', issue.id, 'commented', actorOf(req), comment);
  issue.updatedAt = entry.timestamp;
  res.status(201).json(entry);
}));

export default router;
