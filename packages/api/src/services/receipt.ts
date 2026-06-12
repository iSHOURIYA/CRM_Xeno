import prisma from '../lib/prisma';
import { AppError } from '../lib/errors';
import { z } from 'zod';

export const receiptSchema = z.object({
  campaignId: z.string(),
  customerId: z.string(),
  status: z.enum(['SENT', 'DELIVERED', 'OPENED', 'READ', 'CLICKED', 'FAILED']),
});

export type ReceiptInput = z.infer<typeof receiptSchema>;

export async function processReceipt(input: ReceiptInput) {
  const existing = await prisma.campaignRecipient.findUnique({
    where: {
      campaignId_customerId: {
        campaignId: input.campaignId,
        customerId: input.customerId,
      },
    },
  });

  if (!existing) {
    throw new AppError('CampaignRecipient not found', 404);
  }

  const updated = await prisma.campaignRecipient.update({
    where: {
      campaignId_customerId: {
        campaignId: input.campaignId,
        customerId: input.customerId,
      },
    },
    data: { status: input.status },
  });

  return updated;
}
