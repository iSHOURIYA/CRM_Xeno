import prisma from '../lib/prisma';

export interface DashboardResponse {
  summary: {
    totalCustomers: number;
    totalOrders: number;
    totalRevenue: number;
    averageOrderValue: number;
    totalProducts: number;
    totalCampaigns: number;
    totalSegments: number;
    totalEvents: number;
  };
  campaignPerformance: {
    totalSent: number;
    totalDelivered: number;
    totalOpened: number;
    totalRead: number;
    totalClicked: number;
    totalFailed: number;
    overallOpenRate: number;
    overallCtr: number;
  };
  customerGrowth: {
    total: number;
    repeatCustomers: number;
    repeatRate: number;
    signupsByMonth: { month: string; count: number }[];
  };
  revenueBreakdown: {
    total: number;
    campaignAttributed: number;
    campaignAttributedPercent: number;
  };
  ordersOverTime: { month: string; count: number; revenue: number }[];
  topProducts: { name: string; category: string | null; orders: number; revenue: number }[];
  channelBreakdown: { channel: string; sent: number; opened: number; openRate: number }[];
  segmentSizes: { name: string; size: number }[];
  recentCampaigns: {
    id: string;
    name?: string;
    channel: string;
    status: string;
    message: string;
    sent: number;
    delivered: number;
    opened: number;
    read: number;
    clicked: number;
    failed: number;
    launchedAt: string | null;
  }[];
}

export async function getDashboard(businessId: string): Promise<DashboardResponse> {
  const [
    customerCount,
    orderAgg,
    productCount,
    campaignCount,
    segmentCount,
    eventCount,
    repeatCount,
    signupsRaw,
    ordersRaw,
    topProductsRaw,
    campaignList,
    allRecipients,
    attributedAgg,
  ] = await Promise.all([
    prisma.customer.count({ where: { businessId } }),
    prisma.order.aggregate({ where: { businessId }, _count: true, _sum: { amount: true } }),
    prisma.product.count({ where: { businessId } }),
    prisma.campaign.count({ where: { businessId } }),
    prisma.segment.count({ where: { businessId } }),
    prisma.businessEvent.count({ where: { businessId } }),
    prisma.customer.count({ where: { businessId, totalOrders: { gt: 1 } } }),
    prisma.customer.findMany({
      where: { businessId, signupDate: { not: null } },
      select: { signupDate: true },
    }),
    prisma.order.findMany({
      where: { businessId },
      select: { amount: true, orderDate: true },
    }),
    prisma.order.groupBy({
      by: ['productId'],
      where: { businessId, productId: { not: null } },
      _count: { id: true },
      _sum: { amount: true },
      orderBy: { _count: { id: 'desc' } },
      take: 10,
    }),
    prisma.campaign.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, channel: true, status: true, message: true, launchedAt: true },
    }),
    prisma.campaignRecipient.groupBy({
      by: ['status'],
      where: { campaign: { businessId } },
      _count: { status: true },
    }),
    prisma.attributedOrder.aggregate({
      where: { businessId },
      _sum: { revenue: true },
      _count: true,
    }),
  ]);

  const productIds = topProductsRaw.map(r => r.productId!).filter(Boolean);
  const products = productIds.length > 0
    ? await prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, category: true } })
    : [];
  const productMap = new Map(products.map(p => [p.id, p]));

  const totalRevenue = orderAgg._sum.amount || 0;
  const totalOrders = orderAgg._count;

  const summary = {
    totalCustomers: customerCount,
    totalOrders,
    totalRevenue,
    averageOrderValue: totalOrders > 0 ? Math.round((totalRevenue / totalOrders) * 100) / 100 : 0,
    totalProducts: productCount,
    totalCampaigns: campaignCount,
    totalSegments: segmentCount,
    totalEvents: eventCount,
  };

  const counts: Record<string, number> = { SENT: 0, DELIVERED: 0, OPENED: 0, READ: 0, CLICKED: 0, FAILED: 0 };
  for (const r of allRecipients) {
    counts[r.status] = (counts[r.status] || 0) + r._count.status;
  }

  const totalSent = counts.SENT + counts.DELIVERED + counts.OPENED + counts.READ + counts.CLICKED + counts.FAILED;
  const campaignPerformance = {
    totalSent,
    totalDelivered: counts.DELIVERED,
    totalOpened: counts.OPENED,
    totalRead: counts.READ,
    totalClicked: counts.CLICKED,
    totalFailed: counts.FAILED,
    overallOpenRate: totalSent > 0 ? Math.round((counts.OPENED / totalSent) * 1000) / 10 : 0,
    overallCtr: counts.OPENED > 0 ? Math.round((counts.CLICKED / counts.OPENED) * 1000) / 10 : 0,
  };

  const signupsByMonthMap = new Map<string, number>();
  for (const c of signupsRaw) {
    if (!c.signupDate) continue;
    const key = `${c.signupDate.getFullYear()}-${String(c.signupDate.getMonth() + 1).padStart(2, '0')}`;
    signupsByMonthMap.set(key, (signupsByMonthMap.get(key) || 0) + 1);
  }
  const signupsByMonth = Array.from(signupsByMonthMap.entries())
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const customerGrowth = {
    total: customerCount,
    repeatCustomers: repeatCount,
    repeatRate: customerCount > 0 ? Math.round((repeatCount / customerCount) * 1000) / 10 : 0,
    signupsByMonth,
  };

  const campaignAttributed = attributedAgg._sum.revenue || 0;
  const revenueBreakdown = {
    total: totalRevenue,
    campaignAttributed,
    campaignAttributedPercent: totalRevenue > 0 ? Math.round((campaignAttributed / totalRevenue) * 1000) / 10 : 0,
  };

  const ordersByMonthMap = new Map<string, { count: number; revenue: number }>();
  for (const o of ordersRaw) {
    const key = `${o.orderDate.getFullYear()}-${String(o.orderDate.getMonth() + 1).padStart(2, '0')}`;
    const existing = ordersByMonthMap.get(key) || { count: 0, revenue: 0 };
    existing.count++;
    existing.revenue += o.amount;
    ordersByMonthMap.set(key, existing);
  }
  const ordersOverTime = Array.from(ordersByMonthMap.entries())
    .map(([month, data]) => ({ month, count: data.count, revenue: Math.round(data.revenue * 100) / 100 }))
    .sort((a, b) => a.month.localeCompare(b.month));

  const topProducts = topProductsRaw
    .map(r => {
      const p = productMap.get(r.productId!);
      return {
        name: p?.name || 'Unknown',
        category: p?.category || null,
        orders: r._count.id,
        revenue: Math.round((r._sum.amount || 0) * 100) / 100,
      };
    });

  const channelDataMap = new Map<string, { sent: number; opened: number }>();
  for (const camp of campaignList) {
    const ch = camp.channel;
    const existing = channelDataMap.get(ch) || { sent: 0, opened: 0 };
    existing.sent++;
    channelDataMap.set(ch, existing);
  }
  const channelBreakdown = Array.from(channelDataMap.entries()).map(([channel, data]) => ({
    channel,
    sent: data.sent,
    opened: data.opened,
    openRate: data.sent > 0 ? Math.round((data.opened / data.sent) * 1000) / 10 : 0,
  }));

  const segments = await prisma.segment.findMany({
    where: { businessId },
    select: { name: true, audienceSize: true },
    orderBy: { audienceSize: 'desc' },
    take: 10,
  });
  const segmentSizes = segments.map(s => ({ name: s.name, size: s.audienceSize }));

  const campaignIds = campaignList.map(c => c.id);
  const campaignRecipientCounts = await prisma.campaignRecipient.groupBy({
    by: ['campaignId', 'status'],
    where: { campaignId: { in: campaignIds } },
    _count: { status: true },
  });
  const campaignStatsMap = new Map<string, { sent: number; delivered: number; opened: number; read: number; clicked: number; failed: number }>();
  for (const r of campaignRecipientCounts) {
    const stats = campaignStatsMap.get(r.campaignId) || { sent: 0, delivered: 0, opened: 0, read: 0, clicked: 0, failed: 0 };
    if (r.status === 'SENT') stats.sent = r._count.status;
    else if (r.status === 'DELIVERED') stats.delivered = r._count.status;
    else if (r.status === 'OPENED') stats.opened = r._count.status;
    else if (r.status === 'READ') stats.read = r._count.status;
    else if (r.status === 'CLICKED') stats.clicked = r._count.status;
    else if (r.status === 'FAILED') stats.failed = r._count.status;
    campaignStatsMap.set(r.campaignId, stats);
  }

  const recentCampaigns = campaignList.map(c => {
    const stats = campaignStatsMap.get(c.id) || { sent: 0, delivered: 0, opened: 0, read: 0, clicked: 0, failed: 0 };
    return {
      id: c.id,
      channel: c.channel,
      status: c.status,
      message: c.message,
      ...stats,
      totalSent: stats.sent + stats.delivered + stats.opened + stats.read + stats.clicked + stats.failed,
      launchedAt: c.launchedAt?.toISOString() || null,
    };
  });

  return {
    summary,
    campaignPerformance,
    customerGrowth,
    revenueBreakdown,
    ordersOverTime,
    topProducts,
    channelBreakdown,
    segmentSizes,
    recentCampaigns,
  };
}
