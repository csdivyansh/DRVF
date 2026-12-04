import { Router } from 'express';
import { z } from 'zod';
import { db } from '../data/store.js';
import { hashPassword } from '../data/seed.js';
import { asyncHandler, HttpError, parseBody, requireAuth, signToken } from '../middleware/http.js';
import { recordAudit } from '../services/auditService.js';

const router = Router();

const LoginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

router.post('/login', asyncHandler((req, res) => {
  const { email, password } = parseBody(LoginSchema, req.body);
  const record = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!record || record.passwordHash !== hashPassword(password)) throw new HttpError(401, 'Invalid email or password');
  const { passwordHash: _ignored, ...user } = record;
  recordAudit('auth', user.id, 'signed_in', user, `${user.name} signed in`);
  res.json({ token: signToken(user.id), user });
}));

router.get('/me', requireAuth, (req, res) => {
  res.json(req.user);
});

export default router;
