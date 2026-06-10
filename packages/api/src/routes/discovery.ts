import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { runDiscovery } from '../services/discovery';

const router = Router();

router.use(authenticate);

router.post(
  '/:businessId/discover',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const result = await runDiscovery(req.params.businessId as string);
    res.json(result);
  }),
);

export default router;
