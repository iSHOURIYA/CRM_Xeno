import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { create, getById, update, list, remove, createBusinessSchema, updateBusinessSchema } from '../services/businesses';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = createBusinessSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }
    const business = await create(req.user!.userId, parsed.data);
    res.status(201).json(business);
  }),
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const businesses = await list(req.user!.userId);
    res.json(businesses);
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const business = await getById(req.user!.userId, req.params.id as string);
    res.json(business);
  }),
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = updateBusinessSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }
    const business = await update(req.user!.userId, req.params.id as string, parsed.data);
    res.json(business);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await remove(req.user!.userId, req.params.id as string);
    res.json(result);
  }),
);

export default router;
