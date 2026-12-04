import { Router } from 'express';
import { z } from 'zod';
import { db } from '../data/store.js';
import { actorOf, asyncHandler, HttpError, parseBody } from '../middleware/http.js';
import { recentAudit, recordAudit } from '../services/auditService.js';
import { buildDashboard } from '../services/dashboardService.js';
import { reconciliationReport, validationReport } from '../services/reportService.js';

const router = Router();

router.get('/dashboard', (_req, res) => {
  res.json(buildDashboard());
});

router.get('/users', (_req, res) => {
  res.json(db.users.map(({ passwordHash: _ignored, ...u }) => u));
});

router.get('/audit', (req, res) => {
  res.json(recentAudit(Math.min(Number(req.query.limit) || 50, 500)));
});

const RangeSchema = z.object({ from: z.string().optional(), to: z.string().optional() });

router.get('/reports/validation', asyncHandler((req, res) => {
  res.json(validationReport(parseBody(RangeSchema, req.query)));
}));

router.get('/reports/reconciliation', asyncHandler((req, res) => {
  res.json(reconciliationReport(parseBody(RangeSchema, req.query)));
}));

const SettingsSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  timezone: z.string().min(1),
  dateFormat: z.string().min(1),
  qualityThreshold: z.number().min(50).max(100),
  defaultTolerance: z.number().min(0).max(100),
  retentionDays: z.number().int().min(30).max(3650),
  autoCreateIssues: z.boolean(),
  notifications: z.object({ email: z.boolean(), slack: z.boolean(), criticalOnly: z.boolean(), dailyDigest: z.boolean() }),
});

router.get('/settings', (_req, res) => {
  res.json(db.settings);
});

router.put('/settings', asyncHandler((req, res) => {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'Only administrators can change workspace settings');
  db.settings = parseBody(SettingsSchema, req.body);
  recordAudit('settings', 'settings', 'updated', actorOf(req), 'Workspace settings updated');
  res.json(db.settings);
}));

export default router;
