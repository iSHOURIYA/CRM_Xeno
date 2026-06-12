import axios from 'axios';
import prisma from '../lib/prisma';
import { openai } from '../lib/openai';
import { AppError } from '../lib/errors';
import { buildCustomerWhere } from './ruleEngine';
import { z } from 'zod';

const CHANNEL_SVC_URL = process.env.CHANNEL_SVC_URL || 'http://localhost:3002';

export const createCampaignSchema = z.object({
  segmentId: z.string(),
  channel: z.enum(['WHATSAPP', 'EMAIL', 'SMS']),
  message: z.string().min(1).max(5000),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export async function create(businessId: string, input: CreateCampaignInput) {
  const segment = await prisma.segment.findUnique({ where: { id: input.segmentId } });
  if (!segment || segment.businessId !== businessId) {
    throw new AppError('Segment not found', 404);
  }

  return prisma.campaign.create({
    data: {
      businessId,
      segmentId: input.segmentId,
      channel: input.channel,
      message: input.message,
    },
  });
}

export async function list(businessId: string) {
  return prisma.campaign.findMany({
    where: { businessId },
    include: { segment: { select: { name: true, audienceSize: true } } },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getById(businessId: string, campaignId: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { segment: { select: { name: true, description: true, rulesJson: true, audienceSize: true } } },
  });
  if (!campaign || campaign.businessId !== businessId) {
    throw new AppError('Campaign not found', 404);
  }
  return campaign;
}

export interface AiAssistResult {
  channel: string;
  message: string;
}

export async function aiAssist(businessId: string, campaignId: string): Promise<AiAssistResult> {
  const campaign = await getById(businessId, campaignId);

  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw new AppError('Business not found', 404);

  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return {
      channel: 'WHATSAPP',
      message: `Hi there! We have a special offer just for you at ${business.name}. Check it out!`,
    };
  }

  const systemPrompt = `You are an AI marketing assistant for a CRM. Given a business and a target segment, recommend the best channel (WHATSAPP, EMAIL, or SMS) and draft a campaign message.
Return JSON with: channel (string) and message (string).`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: `Business: ${business.name} (${business.industry})\nProblem: ${business.problem || 'N/A'}\nSegment: ${campaign.segment.name}\nSegment description: ${campaign.segment.description || 'N/A'}\nCurrent draft message: ${campaign.message}\n\nRecommend a channel and improve the message.` },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.7,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) throw new AppError('AI returned empty response', 500);

  try {
    const parsed = JSON.parse(content);
    return {
      channel: parsed.channel || 'WHATSAPP',
      message: parsed.message || campaign.message,
    };
  } catch {
    throw new AppError('Failed to parse AI response', 500);
  }
}

export async function launch(businessId: string, campaignId: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { segment: true },
  });
  if (!campaign || campaign.businessId !== businessId) {
    throw new AppError('Campaign not found', 404);
  }

  if (campaign.status !== 'DRAFT') {
    throw new AppError('Campaign has already been launched', 400);
  }

  const rules = (campaign.segment.rulesJson || []) as { field: string; operator: string; value: any }[];
  const where = buildCustomerWhere(businessId, rules.map(r => ({
    field: r.field,
    operator: r.operator as any,
    value: r.value,
  })));

  if (!where) {
    throw new AppError('Segment rules contain unknown fields. No customers matched.', 400);
  }

  const liveAudience = await prisma.customer.count({ where });

  if (liveAudience !== campaign.segment.audienceSize) {
    await prisma.segment.update({
      where: { id: campaign.segment.id },
      data: { audienceSize: liveAudience },
    });
  }

  if (liveAudience === 0) {
    throw new AppError(
      `No customers match the current segment criteria. Stored audience was ${campaign.segment.audienceSize} but live count is 0. Try re-running metrics or editing the segment rules.`,
      400,
    );
  }

  const customers = await prisma.customer.findMany({
    where,
    select: { id: true },
  });

  await prisma.campaignRecipient.createMany({
    data: customers.map(c => ({
      campaignId,
      customerId: c.id,
    })),
  });

  await prisma.campaign.update({
    where: { id: campaignId },
    data: {
      status: 'SENT',
      launchedAt: new Date(),
    },
  });

  for (const customer of customers) {
    axios.post(`${CHANNEL_SVC_URL}/api/send`, {
      campaignId,
      customerId: customer.id,
      channel: campaign.channel,
      message: campaign.message,
    }).catch((err: any) => {
      console.error(`[campaigns] Failed to send to channel-svc for ${customer.id}:`, err.message);
    });
  }

  return { recipientsCreated: customers.length, status: 'SENT' };
}
