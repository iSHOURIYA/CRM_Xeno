import prisma from '../lib/prisma';

export interface CampaignAnalytics {
  campaignId: string;
  sent: number;
  delivered: number;
  opened: number;
  read: number;
  clicked: number;
  failed: number;
}

export async function getCampaignAnalytics(campaignId: string): Promise<CampaignAnalytics> {
  const counts = await prisma.campaignRecipient.groupBy({
    by: ['status'],
    where: { campaignId },
    _count: { status: true },
  });

  const result: CampaignAnalytics = {
    campaignId,
    sent: 0,
    delivered: 0,
    opened: 0,
    read: 0,
    clicked: 0,
    failed: 0,
  };

  for (const row of counts) {
    switch (row.status) {
      case 'SENT': result.sent = row._count.status; break;
      case 'DELIVERED': result.delivered = row._count.status; break;
      case 'OPENED': result.opened = row._count.status; break;
      case 'READ': result.read = row._count.status; break;
      case 'CLICKED': result.clicked = row._count.status; break;
      case 'FAILED': result.failed = row._count.status; break;
    }
  }

  return result;
}
