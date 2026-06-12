import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { getCampaignDetails } from '../services/campaignDetails';

const router = Router();

router.use(authenticate);

router.get(
  '/:businessId/campaigns/:campaignId/details',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const details = await getCampaignDetails(req.params.businessId as string, req.params.campaignId as string);
    res.json(details);
  }),
);

export default router;
