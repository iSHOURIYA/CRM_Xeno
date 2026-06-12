import prisma from '../lib/prisma';
import { openai } from '../lib/openai';
import { AppError } from '../lib/errors';
import { Rule, buildCustomerWhere } from './ruleEngine';
import { z } from 'zod';

export const createSegmentSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  rules: z.array(z.object({
    field: z.string(),
    operator: z.enum(['gt', 'gte', 'lt', 'lte', 'eq', 'ne']),
    value: z.union([z.number(), z.string()]),
  })),
});

export type CreateSegmentInput = z.infer<typeof createSegmentSchema>;

interface AiSegmentResult {
  name: string;
  description: string;
  rules: Rule[];
}

export async function create(businessId: string, input: CreateSegmentInput) {
  const audienceSize = await computeAudienceSize(businessId, input.rules);

  return prisma.segment.create({
    data: {
      businessId,
      name: input.name,
      description: input.description,
      rulesJson: input.rules as any,
      audienceSize,
    },
  });
}

export async function generateFromAi(businessId: string, userPrompt: string): Promise<AiSegmentResult> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    include: {
      _count: { select: { customers: true, orders: true } },
    },
  });
  if (!business) throw new AppError('Business not found', 404);

  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    const lower = userPrompt.toLowerCase();
    if (lower.includes('churn') || lower.includes('disappeared') || lower.includes('inactive') || lower.includes('left') || lower.includes('gone')) {
      return {
        name: 'Potential Churn',
        description: 'Customers who used to be active but haven\'t purchased recently',
        rules: [
          { field: 'daysSinceLastPurchase', operator: 'gt', value: 60 },
          { field: 'totalOrders', operator: 'gt', value: 3 },
        ],
      };
    }
    if (lower.includes('high') || lower.includes('valuable') || lower.includes('top') || lower.includes('big')) {
      return {
        name: 'High Value Customers',
        description: 'Customers with highest total spend',
        rules: [
          { field: 'totalSpend', operator: 'gt', value: 5000 },
        ],
      };
    }
    if (lower.includes('new') || lower.includes('recent') || lower.includes('fresh')) {
      return {
        name: 'Recent Customers',
        description: 'Recently signed up customers',
        rules: [
          { field: 'totalOrders', operator: 'lt', value: 3 },
        ],
      };
    }
    return {
      name: 'All Customers',
      description: 'All customers in the database',
      rules: [],
    };
  }

  const systemPrompt = `You are an AI that generates customer segments for a CRM.
Given a business description and a user request, generate a segment definition.
Return JSON with: name, description, and rules (array of {field, operator, value}).
Available fields: daysSinceLastPurchase, totalOrders, totalSpend, signupDate, lastPurchaseDate
Available operators: gt, gte, lt, lte, eq, ne
Values should be numbers for numeric fields.`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: `Business: ${business.name} (${business.industry})\nCustomers: ${business._count.customers}\nOrders: ${business._count.orders}\nRequest: ${userPrompt}` },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.5,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) throw new AppError('AI returned empty response', 500);

  try {
    const parsed = JSON.parse(content);
    return {
      name: parsed.name || 'AI Segment',
      description: parsed.description || '',
      rules: parsed.rules || [],
    };
  } catch {
    throw new AppError('Failed to parse AI response', 500);
  }
}

export async function computeAudienceSize(businessId: string, rules: Rule[]): Promise<number> {
  const where = buildCustomerWhere(businessId, rules);
  if (!where) return 0;
  return prisma.customer.count({ where });
}

export async function list(businessId: string) {
  return prisma.segment.findMany({
    where: { businessId },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getById(businessId: string, segmentId: string) {
  const segment = await prisma.segment.findUnique({ where: { id: segmentId } });
  if (!segment || segment.businessId !== businessId) {
    throw new AppError('Segment not found', 404);
  }
  return segment;
}


