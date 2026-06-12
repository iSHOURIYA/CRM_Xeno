import prisma from '../lib/prisma';
import { getCampaignAnalytics, CampaignAnalytics } from './analytics';
import { getCampaignAttribution } from './attribution';

export interface CampaignRecipientRow {
  customerId: string;
  customerName: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  updatedAt: Date | null;
}

export interface CampaignDetails {
  id: string;
  channel: string;
  message: string;
  status: string;
  launchedAt: Date | null;
  createdAt: Date;
  segment: {
    id: string;
    name: string;
    description: string | null;
    audienceSize: number;
  };
  analytics: CampaignAnalytics;
  recipients: CampaignRecipientRow[];
  attribution: {
    totalOrders: number;
    totalRevenue: number;
  };
}

export async function getCampaignDetails(businessId: string, campaignId: string): Promise<CampaignDetails> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: {
      segment: { select: { id: true, name: true, description: true, audienceSize: true } },
    },
  });

  if (!campaign || campaign.businessId !== businessId) {
    throw new Error('Campaign not found');
  }

  const [analytics, recipients, attribution] = await Promise.all([
    getCampaignAnalytics(campaignId),
    prisma.campaignRecipient.findMany({
      where: { campaignId },
      include: {
        customer: { select: { name: true, email: true, phone: true, customerId: true } },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    getCampaignAttribution(businessId, campaignId),
  ]);

  return {
    id: campaign.id,
    channel: campaign.channel,
    message: campaign.message,
    status: campaign.status,
    launchedAt: campaign.launchedAt,
    createdAt: campaign.createdAt,
    segment: campaign.segment,
    analytics,
    recipients: recipients.map(r => ({
      customerId: r.customer.customerId,
      customerName: r.customer.name,
      email: r.customer.email,
      phone: r.customer.phone,
      status: r.status,
      updatedAt: r.updatedAt,
    })),
    attribution: {
      totalOrders: attribution.totalOrders,
      totalRevenue: attribution.totalRevenue,
    },
  };
}
