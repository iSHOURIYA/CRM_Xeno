import prisma from '../lib/prisma';
import { AppError } from '../lib/errors';

export interface MetricsResult {
  customersUpdated: number;
}

export async function runMetrics(businessId: string): Promise<MetricsResult> {
  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw new AppError('Business not found', 404);

  const customers = await prisma.customer.findMany({
    where: { businessId },
    select: { id: true, customerId: true },
  });

  if (customers.length === 0) {
    return { customersUpdated: 0 };
  }

  const customerIds = customers.map(c => c.id);

  const orderAggs = await prisma.order.groupBy({
    by: ['customerId'],
    where: { businessId, customerId: { in: customerIds } },
    _count: { id: true },
    _sum: { amount: true },
    _max: { orderDate: true },
  });

  const orderCounts = new Map<string, { count: number; totalSpend: number; lastPurchase: Date }>();
  for (const agg of orderAggs) {
    orderCounts.set(agg.customerId, {
      count: agg._count.id,
      totalSpend: agg._sum.amount || 0,
      lastPurchase: agg._max.orderDate || new Date(0),
    });
  }

  const favoriteProducts = await prisma.order.groupBy({
    by: ['customerId', 'productId'],
    where: {
      businessId,
      customerId: { in: customerIds },
      productId: { not: null },
    },
    _count: { id: true },
  });

  const favoriteMap = new Map<string, { productId: string; count: number }>();
  for (const fp of favoriteProducts) {
    if (!fp.productId) continue;
    const current = favoriteMap.get(fp.customerId);
    if (!current || fp._count.id > current.count) {
      favoriteMap.set(fp.customerId, { productId: fp.productId, count: fp._count.id });
    }
  }

  const now = new Date();
  let updated = 0;

  for (const customer of customers) {
    const orderData = orderCounts.get(customer.id);
    const totalOrders = orderData?.count || 0;
    const totalSpend = orderData?.totalSpend || 0;
    const lastPurchaseDate = orderData?.lastPurchase;
    const daysSince = lastPurchaseDate
      ? Math.floor((now.getTime() - lastPurchaseDate.getTime()) / (1000 * 60 * 60 * 24))
      : 0;
    const favoriteProductId = favoriteMap.get(customer.id)?.productId || null;

    await prisma.customer.update({
      where: { id: customer.id },
      data: {
        totalOrders,
        totalSpend,
        lastPurchaseDate,
        daysSinceLastPurchase: daysSince,
        favoriteProductId,
      },
    });
    updated++;
  }

  return { customersUpdated: updated };
}
