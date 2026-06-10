import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { runMetrics } from '../services/metrics';

const router = Router();

router.use(authenticate);

router.post(
  '/:businessId/metrics/run',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await runMetrics(req.params.businessId as string);
    res.json(result);
  }),
);

export default router;
