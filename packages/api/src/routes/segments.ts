import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { create, generateFromAi, list, getById, createSegmentSchema } from '../services/segments';

const router = Router();

router.use(authenticate);

router.post(
  '/:businessId/segments',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const parsed = createSegmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }
    const segment = await create(req.params.businessId as string, parsed.data);
    res.status(201).json(segment);
  }),
);

router.post(
  '/:businessId/segments/ai',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const prompt = (req.body.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'prompt is required' });
      return;
    }
    const result = await generateFromAi(req.params.businessId as string, prompt);
    res.json(result);
  }),
);

router.get(
  '/:businessId/segments',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const segments = await list(req.params.businessId as string);
    res.json(segments);
  }),
);

router.get(
  '/:businessId/segments/:segmentId',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const segment = await getById(req.params.businessId as string, req.params.segmentId as string);
    res.json(segment);
  }),
);

export default router;
