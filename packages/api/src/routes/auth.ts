import { Router } from 'express';
import { signup, login, signupSchema, loginSchema } from '../services/auth';
import { asyncHandler } from '../middleware/asyncHandler';

const router = Router();

router.post(
  '/signup',
  asyncHandler(async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }
    const result = await signup(parsed.data);
    res.status(201).json(result);
  }),
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }
    const result = await login(parsed.data);
    res.json(result);
  }),
);

export default router;
