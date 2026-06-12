import prisma from '../lib/prisma';
import { AppError } from '../lib/errors';
import { z } from 'zod';

const ATTRIBUTION_WINDOW_DAYS = parseInt(process.env.ATTRIBUTION_WINDOW_DAYS || '7', 10);

export const attributeOrderSchema = z.object({
  orderId: z.string(),
  customerId: z.string(),
  revenue: z.number().min(0),
});

export type AttributeOrderInput = z.infer<typeof attributeOrderSchema>;

export interface CampaignAttribution {
  campaignId: string;
  attributedOrders: {
    orderId: string;
    customerId: string;
    customerName: string | null;
    revenue: number;
    attributedAt: Date;
  }[];
  totalRevenue: number;
  totalOrders: number;
}

export async function attributeOrder(
  businessId: string,
  campaignId: string,
  input: AttributeOrderInput,
) {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign || campaign.businessId !== businessId) {
    throw new AppError('Campaign not found', 404);
  }

  const customer = await prisma.customer.findFirst({
    where: { businessId, customerId: input.customerId },
  });
  if (!customer) {
    throw new AppError('Customer not found', 404);
  }

  const recipient = await prisma.campaignRecipient.findUnique({
    where: {
      campaignId_customerId: {
        campaignId,
        customerId: customer.id,
      },
    },
  });
  if (!recipient) {
    throw new AppError('Customer was not part of this campaign', 400);
  }

  const existing = await prisma.attributedOrder.findUnique({
    where: { campaignId_orderId: { campaignId, orderId: input.orderId } },
  });
  if (existing) {
    throw new AppError('Order already attributed to this campaign', 409);
  }

  return prisma.attributedOrder.create({
    data: {
      campaignId,
      customerId: customer.id,
      orderId: input.orderId,
      businessId,
      revenue: input.revenue,
    },
  });
}

export async function getCampaignAttribution(businessId: string, campaignId: string): Promise<CampaignAttribution> {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign || campaign.businessId !== businessId) {
    throw new AppError('Campaign not found', 404);
  }

  const attributions = await prisma.attributedOrder.findMany({
    where: { campaignId },
    include: { customer: { select: { customerId: true, name: true } } },
    orderBy: { attributedAt: 'desc' },
  });

  return {
    campaignId,
    attributedOrders: attributions.map(a => ({
      orderId: a.orderId,
      customerId: a.customer.customerId,
      customerName: a.customer.name,
      revenue: a.revenue,
      attributedAt: a.attributedAt,
    })),
    totalRevenue: attributions.reduce((sum, a) => sum + a.revenue, 0),
    totalOrders: attributions.length,
  };
}

export async function autoAttributeOrders(businessId: string): Promise<{ attributed: number }> {
  const campaigns = await prisma.campaign.findMany({
    where: { businessId, status: 'SENT', launchedAt: { not: null } },
    select: { id: true, launchedAt: true },
    orderBy: { launchedAt: 'desc' },
  });

  if (campaigns.length === 0) return { attributed: 0 };

  let totalAttributed = 0;

  const existingAttributions = await prisma.attributedOrder.findMany({
    where: { businessId },
    select: { orderId: true },
  });
  const alreadyAttributed = new Set(existingAttributions.map(a => a.orderId));

  for (const campaign of campaigns) {
    if (!campaign.launchedAt) continue;
    const windowStart = new Date(campaign.launchedAt);
    const windowEnd = new Date(windowStart);
    windowEnd.setDate(windowEnd.getDate() + ATTRIBUTION_WINDOW_DAYS);

    const recipients = await prisma.campaignRecipient.findMany({
      where: { campaignId: campaign.id },
      select: { customerId: true },
    });

    if (recipients.length === 0) continue;

    const recipientCustomerIds = recipients.map(r => r.customerId);

    const orders = await prisma.order.findMany({
      where: {
        businessId,
        customerId: { in: recipientCustomerIds },
        orderDate: { gte: windowStart, lte: windowEnd },
      },
      select: { id: true, orderId: true, customerId: true, amount: true },
    });

    for (const order of orders) {
      if (alreadyAttributed.has(order.orderId)) continue;

      await prisma.attributedOrder.create({
        data: {
          campaignId: campaign.id,
          customerId: order.customerId,
          orderId: order.orderId,
          businessId,
          revenue: order.amount,
        },
      });

      alreadyAttributed.add(order.orderId);
      totalAttributed++;
    }
  }

  return { attributed: totalAttributed };
}
