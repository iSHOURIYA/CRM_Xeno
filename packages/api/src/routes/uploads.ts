import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/asyncHandler';
import { uploadCsv } from '../middleware/upload';
import { processUpload } from '../services/upload';
import { getById as getBusiness } from '../services/businesses';

const router = Router();

function uploadMiddleware(req: Request, res: Response, next: NextFunction) {
  uploadCsv(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }
    next();
  });
}

router.use(authenticate);

async function handleUpload(req: Request, res: Response, fileType: string) {
  const businessId = req.params.businessId as string;
  await getBusiness(req.user!.userId, businessId);
  const result = await processUpload(businessId, req.file!.path, fileType);
  res.status(result.errors.length > 0 ? 400 : 201).json(result);
}

router.post(
  '/:businessId/customers',
  uploadMiddleware,
  asyncHandler(async (req, res) => {
    await handleUpload(req, res, 'CUSTOMERS');
  }),
);

router.post(
  '/:businessId/orders',
  uploadMiddleware,
  asyncHandler(async (req, res) => {
    await handleUpload(req, res, 'ORDERS');
  }),
);

router.post(
  '/:businessId/events',
  uploadMiddleware,
  asyncHandler(async (req, res) => {
    await handleUpload(req, res, 'EVENTS');
  }),
);

export default router;
