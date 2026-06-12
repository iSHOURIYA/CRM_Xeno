import prisma from '../lib/prisma';
import { openai } from '../lib/openai';
import { AppError } from '../lib/errors';
import { getCampaignAnalytics } from './analytics';
import { getPreferredChannel } from './autoPipeline';

export interface InsightPipelineResult {
  summary: string;
  segmentsCreated: { id: string; name: string; audienceSize: number }[];
  campaignsCreated: { id: string; name: string; channel: string; message: string }[];
}

export async function runInsightPipeline(businessId: string, campaignId: string): Promise<InsightPipelineResult> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { segment: true },
  });
  if (!campaign || campaign.businessId !== businessId) {
    throw new AppError('Campaign not found', 404);
  }

  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw new AppError('Business not found', 404);

  const analytics = await getCampaignAnalytics(campaignId);

  const segmentRules = (campaign.segment.rulesJson || []) as { field: string; operator: string; value: any }[];
  const openRate = analytics.delivered > 0 ? ((analytics.opened / analytics.delivered) * 100).toFixed(1) : '0';
  const clickRate = analytics.opened > 0 ? ((analytics.clicked / analytics.opened) * 100).toFixed(1) : '0';
  const failRate = analytics.sent > 0 ? ((analytics.failed / analytics.sent) * 100).toFixed(1) : '0';

  const followUps = await generateFollowUps(business, campaign, analytics, segmentRules);

  return followUps;
}

interface FollowUpSuggestion {
  summary: string;
  followUpSegments: { name: string; description: string; rules: { field: string; operator: string; value: any }[] }[];
  followUpCampaigns: { name: string; segmentName: string; channel: string; message: string }[];
}

async function generateFollowUps(
  business: { name: string; industry: string; problem: string | null },
  campaign: { message: string; channel: string; status: string; segment: { name: string; description: string | null; rulesJson: any } },
  analytics: { sent: number; delivered: number; opened: number; clicked: number; failed: number },
  segmentRules: any[],
): Promise<InsightPipelineResult> {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return generateFallback(business, campaign, analytics);
  }

  const systemPrompt = `You are an AI marketing analyst. Given campaign performance data, generate follow-up actions.

Return JSON with:
- summary: string describing what was learned
- followUpSegments: array of { name, description, rules: [{ field, operator, value }] }
- followUpCampaigns: array of { name, segmentName (must match a followUpSegment name above), channel (WHATSAPP/EMAIL/SMS), message }

Available rule fields: daysSinceLastPurchase, totalOrders, totalSpend
Available operators: gt, gte, lt, lte

Be specific and data-driven. Generate 1-3 follow-up segments and campaigns.`;

  const userPrompt = `Analyze this campaign and recommend follow-up actions.

Business: ${business.name} (${business.industry})
Problem: ${business.problem || 'N/A'}

Campaign: "${campaign.message.slice(0, 100)}"
Channel: ${campaign.channel}
Target Segment: ${campaign.segment.name}

Results:
- Sent: ${analytics.sent}
- Delivered: ${analytics.delivered}
- Opened: ${analytics.opened}
- Clicked: ${analytics.clicked}
- Failed: ${analytics.failed}

Return JSON only.`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.7,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) throw new AppError('AI returned empty response', 500);

  let suggestion: FollowUpSuggestion;
  try {
    suggestion = JSON.parse(content);
  } catch {
    throw new AppError('Failed to parse AI response', 500);
  }

  return saveFollowUps(business, suggestion);
}

async function generateFallback(
  business: { name: string },
  campaign: { message: string; channel: string; segment: { name: string } },
  analytics: { sent: number; delivered: number; opened: number; clicked: number; failed: number },
): Promise<InsightPipelineResult> {
  const segments: FollowUpSuggestion['followUpSegments'] = [];
  const campaigns: FollowUpSuggestion['followUpCampaigns'] = [];
  const findings: string[] = [];

  const hasOpens = analytics.opened > 0;
  const hasClicks = analytics.clicked > 0;
  const hadFailures = analytics.failed > 0;
  const hasNonOpeners = analytics.delivered > analytics.opened;

  if (hasOpens && !hasClicks) {
    segments.push({
      name: 'Opened but Did Not Click',
      description: 'Customers who opened the campaign message but did not click',
      rules: [],
    });
    campaigns.push({
      name: 'Stronger CTA Follow-up',
      segmentName: 'Opened but Did Not Click',
      channel: '',
      message: `We noticed you checked out our offer at ${business.name}. Here's an extra 10% off just for you!`,
    });
    findings.push('Opened but no clicks — try a stronger call-to-action on a different channel.');
  }

  if (hasNonOpeners) {
    segments.push({
      name: 'Did Not Open',
      description: 'Customers who received but did not open the campaign message',
      rules: [],
    });
    campaigns.push({
      name: 'Channel Switch Follow-up',
      segmentName: 'Did Not Open',
      channel: '',
      message: `Last chance! ${business.name} has a special offer waiting for you. Check it out!`,
    });
    findings.push('Many recipients did not open — try a different channel.');
  }

  if (hadFailures) {
    segments.push({
      name: 'Failed Delivery Contacts',
      description: 'Customers whose messages failed to deliver — may need contact info update',
      rules: [],
    });
    findings.push(`${analytics.failed} messages failed — review contact data quality.`);
  }

  if (analytics.clicked > 0) {
    segments.push({
      name: 'Engaged Customers',
      description: 'Customers who clicked through from the campaign — highly engaged',
      rules: [],
    });
    campaigns.push({
      name: 'Engaged Follow-up Offer',
      segmentName: 'Engaged Customers',
      channel: '',
      message: `Thanks for your interest! Here's an exclusive follow-up offer from ${business.name}.`,
    });
    findings.push(`${analytics.clicked} customers clicked — nurture them with a follow-up offer.`);
  }

  const summary = findings.length > 0
    ? `Campaign analysis: ${findings.join(' ')}`
    : 'Campaign completed. No specific follow-up actions generated.';

  return saveFollowUps(business, {
    summary,
    followUpSegments: segments,
    followUpCampaigns: campaigns,
  });
}

async function saveFollowUps(
  business: { name: string; id?: string },
  suggestion: FollowUpSuggestion,
): Promise<InsightPipelineResult> {
  const businessId = business.id || (await prisma.business.findFirst({ where: { name: business.name } }))?.id;
  if (!businessId) throw new AppError('Business not found', 404);

  const segmentsCreated: InsightPipelineResult['segmentsCreated'] = [];
  const campaignsCreated: InsightPipelineResult['campaignsCreated'] = [];

  const segmentMap = new Map<string, string>();

  for (const seg of suggestion.followUpSegments) {
    const audienceSize = seg.rules.length > 0
      ? await prisma.customer.count({ where: { businessId } as any })
      : await prisma.customer.count({ where: { businessId } });

    if (audienceSize === 0) continue;

    const existing = await prisma.segment.findFirst({
      where: { businessId, name: seg.name },
    });

    if (existing) {
      segmentMap.set(seg.name, existing.id);
      segmentsCreated.push({ id: existing.id, name: existing.name, audienceSize: existing.audienceSize });
      continue;
    }

    const created = await prisma.segment.create({
      data: {
        businessId,
        name: seg.name,
        description: seg.description,
        rulesJson: seg.rules as any,
        audienceSize,
      },
    });

    segmentMap.set(seg.name, created.id);
    segmentsCreated.push({ id: created.id, name: created.name, audienceSize: created.audienceSize });
  }

  const preferredChannel = await getPreferredChannel(businessId);

  for (const camp of suggestion.followUpCampaigns) {
    const segId = segmentMap.get(camp.segmentName);
    if (!segId) continue;

    const existing = await prisma.campaign.findFirst({
      where: { businessId, message: { contains: camp.message.slice(0, 30) } },
    });

    if (existing) {
      campaignsCreated.push({
        id: existing.id,
        name: camp.name,
        channel: existing.channel,
        message: existing.message,
      });
      continue;
    }

    const channel = camp.channel || preferredChannel;

    const created = await prisma.campaign.create({
      data: { businessId, segmentId: segId, channel: channel as any, message: camp.message },
    });

    campaignsCreated.push({ id: created.id, name: camp.name, channel: created.channel, message: created.message });
  }

  return {
    summary: suggestion.summary,
    segmentsCreated,
    campaignsCreated,
  };
}
