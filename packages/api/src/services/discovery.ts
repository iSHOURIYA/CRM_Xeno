import prisma from '../lib/prisma';
import { openai } from '../lib/openai';
import { AppError } from '../lib/errors';

interface BusinessSummary {
  name: string;
  industry: string;
  description: string | null;
  problem: string | null;
  goal: string | null;
  customerCount: number;
  orderCount: number;
  totalRevenue: number;
  productCount: number;
  earliestOrder: Date | null;
  latestOrder: Date | null;
  eventSummary: { type: string; count: number }[];
}

interface SuggestedMetric {
  name: string;
  description: string;
}

interface SuggestedSegment {
  name: string;
  description: string;
  rules: string;
}

interface SuggestedCampaign {
  name: string;
  description: string;
  channel: string;
  message: string;
}

export interface DiscoveryResult {
  suggestedMetrics: SuggestedMetric[];
  suggestedSegments: SuggestedSegment[];
  suggestedCampaigns: SuggestedCampaign[];
}

async function collectSummary(businessId: string): Promise<BusinessSummary> {
  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw new AppError('Business not found', 404);

  const [customerCount, orderAgg, productCount, events] = await Promise.all([
    prisma.customer.count({ where: { businessId } }),
    prisma.order.aggregate({
      where: { businessId },
      _count: true,
      _sum: { amount: true },
      _min: { orderDate: true },
      _max: { orderDate: true },
    }),
    prisma.product.count({ where: { businessId } }),
    prisma.businessEvent.groupBy({
      by: ['type'],
      where: { businessId },
      _count: true,
    }),
  ]);

  return {
    name: business.name,
    industry: business.industry,
    description: business.description,
    problem: business.problem,
    goal: business.goal,
    customerCount,
    orderCount: orderAgg._count,
    totalRevenue: orderAgg._sum.amount || 0,
    productCount,
    earliestOrder: orderAgg._min.orderDate,
    latestOrder: orderAgg._max.orderDate,
    eventSummary: events.map(e => ({ type: e.type, count: e._count })),
  };
}

const SYSTEM_PROMPT = `You are an AI business analyst for a CRM platform. Your job is to analyze a business's data and suggest actionable metrics, customer segments, and campaign opportunities.

Return a JSON object with exactly three keys:
1. "suggestedMetrics" — array of { name, description } objects. These are KPIs the business should track.
2. "suggestedSegments" — array of { name, description, rules } objects. Rules should be human-readable filter conditions like "orders_count > 5 AND days_since_last_purchase < 30".
3. "suggestedCampaigns" — array of { name, description, channel, message } objects. Channel should be WHATSAPP, EMAIL, or SMS. Message should be a draft campaign message.

Make suggestions specific to the business's industry and problem. Be practical and data-driven.`;

export async function runDiscovery(businessId: string): Promise<DiscoveryResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return generateFallbackSuggestions(businessId);
  }

  const summary = await collectSummary(businessId);

  const userPrompt = `Analyze this business and suggest 3 metrics, 3 segments, and 3 campaign opportunities.

Business: ${summary.name}
Industry: ${summary.industry}
Description: ${summary.description || 'N/A'}
Problem: ${summary.problem || 'N/A'}
Goal: ${summary.goal || 'N/A'}

Data Summary:
- Customers: ${summary.customerCount}
- Orders: ${summary.orderCount}
- Total Revenue: ₹${summary.totalRevenue.toLocaleString('en-IN')}
- Products: ${summary.productCount}
- Order Period: ${summary.earliestOrder?.toISOString().slice(0, 10) || 'N/A'} to ${summary.latestOrder?.toISOString().slice(0, 10) || 'N/A'}
- Events: ${summary.eventSummary.map(e => `${e.type} (${e.count})`).join(', ') || 'None'}

Return JSON only.`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.7,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new AppError('AI returned empty response', 500);
  }

  try {
    const parsed = JSON.parse(content);
    return {
      suggestedMetrics: parsed.suggestedMetrics || [],
      suggestedSegments: parsed.suggestedSegments || [],
      suggestedCampaigns: parsed.suggestedCampaigns || [],
    };
  } catch {
    throw new AppError('Failed to parse AI response', 500);
  }
}

async function generateFallbackSuggestions(businessId: string): Promise<DiscoveryResult> {
  const summary = await collectSummary(businessId);

  const segments: SuggestedSegment[] = [];
  const campaigns: SuggestedCampaign[] = [];

  if (summary.orderCount > 0) {
    segments.push({
      name: 'Potential Churn',
      description: 'Customers who haven\'t purchased recently despite being formerly active',
      rules: 'days_since_last_purchase > 60 AND orders_count > 3',
    });
    segments.push({
      name: 'High Value Customers',
      description: 'Top spenders who contribute the most revenue',
      rules: 'total_spend > 5000',
    });
    campaigns.push({
      name: 'Win Back Campaign',
      description: 'Re-engage lapsed customers with an incentive',
      channel: 'WHATSAPP',
      message: `We miss you! Enjoy 20% off on your next order at ${summary.name}.`,
    });
    campaigns.push({
      name: 'Reward Loyal Customers',
      description: 'Thank your best customers with an exclusive offer',
      channel: 'EMAIL',
      message: `Thank you for being a valued customer! Here's an exclusive 15% discount just for you.`,
    });
  }

  segments.push({
    name: 'Recent Customers',
    description: 'Customers who signed up recently and are still building habits',
    rules: 'signup_date > 30_days_ago AND orders_count < 3',
  });

  campaigns.push({
    name: 'New Customer Welcome',
    description: 'Onboard new customers with a first-order incentive',
    channel: 'WHATSAPP',
    message: `Welcome to ${summary.name}! Enjoy 10% off your first order today.`,
  });

  return {
    suggestedMetrics: [
      { name: `${summary.industry} Purchase Frequency`, description: `Average number of ${summary.industry.toLowerCase()} purchases per customer per month` },
      { name: 'Customer Retention Rate', description: 'Percentage of customers who made repeat purchases within 90 days' },
      { name: 'Average Order Value', description: `Average amount spent per order (currently ₹${summary.totalRevenue > 0 && summary.orderCount > 0 ? Math.round(summary.totalRevenue / summary.orderCount) : 'N/A'})` },
    ],
    suggestedSegments: segments,
    suggestedCampaigns: campaigns,
  };
}
