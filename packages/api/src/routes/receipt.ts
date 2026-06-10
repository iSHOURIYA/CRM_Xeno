import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler';
import { processReceipt, receiptSchema } from '../services/receipt';

const router = Router();

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = receiptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten().fieldErrors });
      return;
    }
    const result = await processReceipt(parsed.data);
    res.json(result);
  }),
);

export default router;
