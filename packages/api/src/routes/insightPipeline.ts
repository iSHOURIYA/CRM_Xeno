import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { runInsightPipeline } from '../services/insightPipeline';

const router = Router();

router.use(authenticate);

router.post(
  '/:businessId/campaigns/:campaignId/insight-pipeline',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await runInsightPipeline(req.params.businessId as string, req.params.campaignId as string);
    res.json(result);
  }),
);

export default router;
