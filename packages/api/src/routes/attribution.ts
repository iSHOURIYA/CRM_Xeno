import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { attributeOrder, getCampaignAttribution, attributeOrderSchema } from '../services/attribution';

const router = Router();

router.use(authenticate);

router.post(
  '/:businessId/campaigns/:campaignId/attribution',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const parsed = attributeOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }
    const result = await attributeOrder(req.params.businessId as string, req.params.campaignId as string, parsed.data);
    res.status(201).json(result);
  }),
);

router.get(
  '/:businessId/campaigns/:campaignId/attribution',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await getCampaignAttribution(req.params.businessId as string, req.params.campaignId as string);
    res.json(result);
  }),
);

export default router;
