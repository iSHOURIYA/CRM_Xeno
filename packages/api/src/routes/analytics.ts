import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { getCampaignAnalytics } from '../services/analytics';
import { generateInsights } from '../services/insights';

const router = Router();

router.use(authenticate);

router.get(
  '/:businessId/campaigns/:campaignId/analytics',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await getCampaignAnalytics(req.params.campaignId as string);
    res.json(result);
  }),
);

router.get(
  '/:businessId/campaigns/:campaignId/insights',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await generateInsights(req.params.businessId as string, req.params.campaignId as string);
    res.json(result);
  }),
);

export default router;
