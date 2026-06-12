import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { runAutoPipeline } from '../services/autoPipeline';

const router = Router();

router.use(authenticate);

router.post(
  '/:businessId/auto-pipeline',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await runAutoPipeline(req.params.businessId as string);
    res.json(result);
  }),
);

export default router;
