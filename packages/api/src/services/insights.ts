import prisma from '../lib/prisma';
import { openai } from '../lib/openai';
import { AppError } from '../lib/errors';
import { getCampaignAnalytics } from './analytics';

export interface InsightResult {
  summary: string;
  findings: string[];
  recommendations: string[];
}

export async function generateInsights(businessId: string, campaignId: string): Promise<InsightResult> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { segment: { select: { name: true, description: true, audienceSize: true } } },
  });
  if (!campaign || campaign.businessId !== businessId) {
    throw new AppError('Campaign not found', 404);
  }

  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw new AppError('Business not found', 404);

  const analytics = await getCampaignAnalytics(campaignId);

  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    const deliveredRate = analytics.sent > 0 ? ((analytics.delivered / analytics.sent) * 100).toFixed(1) : '0';
    const openRateStr = analytics.delivered > 0 ? ((analytics.opened / analytics.delivered) * 100).toFixed(1) : '0';
    const clickRateStr = analytics.opened > 0 ? ((analytics.clicked / analytics.opened) * 100).toFixed(1) : '0';
    const openRateNum = analytics.delivered > 0 ? analytics.opened / analytics.delivered : 0;
    const clickRateNum = analytics.opened > 0 ? analytics.clicked / analytics.opened : 0;

    return {
      summary: `Campaign "${campaign.message.slice(0, 40)}..." performed with ${deliveredRate}% delivery rate, ${openRateStr}% open rate, and ${clickRateStr}% click rate.`,
      findings: [
        `Total ${analytics.sent} recipients targeted from segment "${campaign.segment.name}".`,
        `${analytics.delivered} messages delivered (${deliveredRate}% delivery rate).`,
        `${analytics.opened} recipients opened the message (${openRateStr}% open rate).`,
        `${analytics.clicked} recipients clicked (${clickRateStr}% click rate).`,
        analytics.failed > 0 ? `${analytics.failed} messages failed to deliver.` : 'No delivery failures recorded.',
      ],
      recommendations: [
        openRateNum < 0.5 ? 'Consider improving the message subject line or preview text to boost open rates.' : 'Open rate is healthy — maintain current messaging approach.',
        clickRateNum < 0.2 ? 'Add a clearer call-to-action or incentive to drive more clicks.' : 'Click rate is strong — consider A/B testing to optimize further.',
        analytics.failed > analytics.sent * 0.05 ? 'High failure rate detected — review contact information quality.' : 'Delivery quality is good.',
        'Run this campaign again with a different discount tier to compare performance.',
      ],
    };
  }

  const systemPrompt = `You are an AI marketing analyst. Analyze campaign performance data and provide insights.
Return JSON with three keys:
- summary: a 1-2 sentence overview of campaign performance
- findings: array of specific data-driven observations (3-5 items)
- recommendations: array of actionable suggestions for future campaigns (3-5 items)

Be specific, data-driven, and practical. Avoid generic advice.`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: `Analyze this campaign and provide insights.

Business: ${business.name} (${business.industry})
Problem: ${business.problem || 'N/A'}

Campaign: "${campaign.message}"
Channel: ${campaign.channel}
Status: ${campaign.status}
Launched: ${campaign.launchedAt?.toISOString().slice(0, 10) || 'N/A'}

Segment: ${campaign.segment.name}
Segment description: ${campaign.segment.description || 'N/A'}

Results:
- Sent: ${analytics.sent}
- Delivered: ${analytics.delivered}
- Opened: ${analytics.opened}
- Clicked: ${analytics.clicked}
- Failed: ${analytics.failed}

Return JSON only.` },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.7,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) throw new AppError('AI returned empty response', 500);

  try {
    const parsed = JSON.parse(content);
    return {
      summary: parsed.summary || 'No summary generated.',
      findings: parsed.findings || [],
      recommendations: parsed.recommendations || [],
    };
  } catch {
    throw new AppError('Failed to parse AI response', 500);
  }
}
