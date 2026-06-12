import prisma from '../lib/prisma';
import { AppError } from '../lib/errors';
import { runMetrics } from './metrics';
import { runDiscovery } from './discovery';

export interface AutoPipelineResult {
  metricsUpdated: number;
  segmentsCreated: { id: string; name: string; audienceSize: number }[];
  campaignsCreated: { id: string; name: string; channel: string; message: string }[];
}

export async function getPreferredChannel(businessId: string): Promise<string> {
  const channels = await prisma.customer.groupBy({
    by: ['preferredChannel'],
    where: { businessId, preferredChannel: { not: null } },
    _count: { preferredChannel: true },
    orderBy: { _count: { preferredChannel: 'desc' } },
    take: 1,
  });
  return channels[0]?.preferredChannel || 'WHATSAPP';
}

export async function runAutoPipeline(businessId: string): Promise<AutoPipelineResult> {
  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw new AppError('Business not found', 404);

  const segmentsCreated: AutoPipelineResult['segmentsCreated'] = [];
  const campaignsCreated: AutoPipelineResult['campaignsCreated'] = [];

  const metrics = await runMetrics(businessId);

  const discovery = await runDiscovery(businessId);

  for (const seg of discovery.suggestedSegments) {
    const rules = parseRulesFromString(seg.rules);
    const audienceSize = rules.length > 0
      ? await prisma.customer.count({ where: buildWhere(businessId, rules) })
      : await prisma.customer.count({ where: { businessId } });

    if (audienceSize === 0) continue;

    const existing = await prisma.segment.findFirst({
      where: { businessId, name: seg.name },
    });
    if (existing) {
      segmentsCreated.push({ id: existing.id, name: existing.name, audienceSize: existing.audienceSize });
      continue;
    }

    const segment = await prisma.segment.create({
      data: {
        businessId,
        name: seg.name,
        description: seg.description,
        rulesJson: rules as any,
        audienceSize,
      },
    });
    segmentsCreated.push({ id: segment.id, name: segment.name, audienceSize: segment.audienceSize });
  }

  const preferredChannel = await getPreferredChannel(businessId);

  const allSegments = await prisma.segment.findMany({
    where: { businessId },
    orderBy: { createdAt: 'asc' },
  });

  const segmentsByName = new Map(allSegments.map(s => [s.name, s]));

  for (let i = 0; i < discovery.suggestedCampaigns.length; i++) {
    const camp = discovery.suggestedCampaigns[i];
    const seg = discovery.suggestedSegments[i] || discovery.suggestedSegments[0];
    const segmentForCampaign = seg ? segmentsByName.get(seg.name) : null;
    if (!segmentForCampaign) continue;

    const existingCampaign = await prisma.campaign.findFirst({
      where: { businessId, message: { contains: camp.message.slice(0, 30) } },
    });
    if (existingCampaign) {
      campaignsCreated.push({
        id: existingCampaign.id,
        name: camp.name,
        channel: existingCampaign.channel,
        message: existingCampaign.message,
      });
      continue;
    }

    const created = await prisma.campaign.create({
      data: {
        businessId,
        segmentId: segmentForCampaign.id,
        channel: preferredChannel as any,
        message: camp.message,
      },
    });
    campaignsCreated.push({ id: created.id, name: camp.name, channel: created.channel, message: created.message });
  }

  return {
    metricsUpdated: metrics.customersUpdated,
    segmentsCreated,
    campaignsCreated,
  };
}

function parseRulesFromString(rulesStr: string): { field: string; operator: string; value: number }[] {
  if (!rulesStr || rulesStr.trim() === '') return [];

  const parts = rulesStr.split(' AND ');
  const result: { field: string; operator: string; value: number }[] = [];

  for (const part of parts) {
    const trimmed = part.trim();
    const numMatch = trimmed.match(/^(\w+)\s*([><]=?)\s*(\d+)(?:_\w+)?$/);
    if (numMatch) {
      const operatorMap: Record<string, string> = { '>': 'gt', '<': 'lt', '>=': 'gte', '<=': 'lte' };
      result.push({
        field: numMatch[1],
        operator: operatorMap[numMatch[2]] || 'eq',
        value: parseInt(numMatch[3], 10),
      });
    }
  }

  return result;
}

const knownFields = new Set([
  'id', 'businessId', 'customerId', 'name', 'email', 'phone', 'city',
  'signupDate', 'preferredChannel', 'totalOrders', 'totalSpend',
  'favoriteProductId', 'lastPurchaseDate', 'daysSinceLastPurchase',
]);

function buildWhere(businessId: string, rules: { field: string; operator: string; value: any }[]) {
  const fieldMapping: Record<string, string> = {
    days_since_last_purchase: 'daysSinceLastPurchase',
    days_since_first_purchase: 'daysSinceLastPurchase',
    days_since_purchase: 'daysSinceLastPurchase',
    last_purchase_days: 'daysSinceLastPurchase',
    total_orders: 'totalOrders',
    orders_count: 'totalOrders',
    order_count: 'totalOrders',
    num_orders: 'totalOrders',
    total_spend: 'totalSpend',
    total_spent: 'totalSpend',
    spend: 'totalSpend',
    signup_date: 'signupDate',
    last_purchase_date: 'lastPurchaseDate',
  };

  const where: any = { businessId };
  for (const rule of rules) {
    const field = fieldMapping[rule.field] || rule.field;
    if (!knownFields.has(field)) continue;

    const val = typeof rule.value === 'string' && !isNaN(Number(rule.value)) ? Number(rule.value) : rule.value;

    if (['signupDate', 'lastPurchaseDate'].includes(field) && typeof val === 'number') continue;

    if (rule.operator === 'gt') where[field] = { gt: val };
    else if (rule.operator === 'gte' || rule.operator === '>=') where[field] = { gte: val };
    else if (rule.operator === 'lt') where[field] = { lt: val };
    else if (rule.operator === 'lte' || rule.operator === '<=') where[field] = { lte: val };
    else if (rule.operator === 'eq') where[field] = val;
  }
  return where;
}
