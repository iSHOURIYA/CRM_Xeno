import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { getById as getBusiness } from '../services/businesses';
import { getDashboard } from '../services/dashboard';

const router = Router();

router.use(authenticate);

router.get(
  '/:businessId/dashboard',
  asyncHandler(async (req, res) => {
    await getBusiness(req.user!.userId, req.params.businessId as string);
    const data = await getDashboard(req.params.businessId as string);
    res.json(data);
  }),
);

export default router;
