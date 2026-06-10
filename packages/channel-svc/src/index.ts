import express from 'express';
import cors from 'cors';
import axios from 'axios';

const app = express();
const PORT = process.env.PORT || 3002;
const CRM_API_URL = process.env.CRM_API_URL || 'http://localhost:3001';

app.use(cors());
app.use(express.json());

const STATUSES = ['DELIVERED', 'OPENED', 'CLICKED', 'FAILED'] as const;

const WEIGHTS: Record<string, number> = {
  DELIVERED: 0.85,
  OPENED: 0.08,
  CLICKED: 0.03,
  FAILED: 0.04,
};

function pickRandomStatus(): string {
  const rand = Math.random();
  let cumulative = 0;

  for (const status of STATUSES) {
    cumulative += WEIGHTS[status];
    if (rand < cumulative) return status;
  }

  return 'DELIVERED';
}

function randomDelay(): number {
  return 1000 + Math.random() * 4000;
}

app.post('/api/send', async (req, res) => {
  const { campaignId, customerId, channel, message } = req.body;

  if (!campaignId || !customerId) {
    res.status(400).json({ error: 'campaignId and customerId are required' });
    return;
  }

  console.log(`[channel-svc] Simulating send to ${customerId} via ${channel || 'unknown'}`);

  const status = pickRandomStatus();

  await new Promise(resolve => setTimeout(resolve, randomDelay()));

  console.log(`[channel-svc] ${customerId} → ${status}`);

  try {
    await axios.post(`${CRM_API_URL}/api/receipt`, {
      campaignId,
      customerId,
      status,
    });
    console.log(`[channel-svc] Callback sent for ${customerId}: ${status}`);
  } catch (err: any) {
    console.error(`[channel-svc] Callback failed for ${customerId}:`, err.message);
  }

  res.json({ status, simulated: true });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`Channel Service running on port ${PORT}`);
});
