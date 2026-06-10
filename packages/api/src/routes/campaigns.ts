import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { create, list, getById, aiAssist, launch, createCampaignSchema } from '../services/campaigns';

const router = Router();

router.use(authenticate);

router.post(
  '/:businessId/campaigns',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const parsed = createCampaignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }
    const campaign = await create(req.params.businessId as string, parsed.data);
    res.status(201).json(campaign);
  }),
);

router.get(
  '/:businessId/campaigns',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const campaigns = await list(req.params.businessId as string);
    res.json(campaigns);
  }),
);

router.get(
  '/:businessId/campaigns/:campaignId',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const campaign = await getById(req.params.businessId as string, req.params.campaignId as string);
    res.json(campaign);
  }),
);

router.post(
  '/:businessId/campaigns/:campaignId/ai-assist',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await aiAssist(req.params.businessId as string, req.params.campaignId as string);
    res.json(result);
  }),
);

router.post(
  '/:businessId/campaigns/:campaignId/launch',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await launch(req.params.businessId as string, req.params.campaignId as string);
    res.json(result);
  }),
);

export default router;
