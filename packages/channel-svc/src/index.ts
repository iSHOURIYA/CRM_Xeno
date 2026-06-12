import express from 'express';
import cors from 'cors';
import axios from 'axios';

const app = express();
const PORT = process.env.PORT || 3002;
const CRM_API_URL = process.env.CRM_API_URL || 'http://localhost:3001';

app.use(cors());
app.use(express.json());

const STATUS_STEPS = ['DELIVERED', 'OPENED', 'READ', 'CLICKED'] as const;

const RETRY_DELAYS = [1000, 2000, 4000];

async function callbackWithRetry(payload: { campaignId: string; customerId: string; status: string }, attempt = 0): Promise<boolean> {
  try {
    await axios.post(`${CRM_API_URL}/api/receipt`, payload);
    return true;
  } catch (err: any) {
    if (attempt < RETRY_DELAYS.length) {
      console.log(`[channel-svc] Retry ${attempt + 1}/${RETRY_DELAYS.length} for ${payload.customerId} (${payload.status}) after ${RETRY_DELAYS[attempt]}ms`);
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[attempt]));
      return callbackWithRetry(payload, attempt + 1);
    }
    console.error(`[channel-svc] Callback failed after ${RETRY_DELAYS.length} retries for ${payload.customerId}: ${payload.status}`);
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function randomDelay(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function shouldHappen(probability: number): boolean {
  return Math.random() < probability;
}

app.post('/api/send', async (req, res) => {
  const { campaignId, customerId, channel, message } = req.body;

  if (!campaignId || !customerId) {
    res.status(400).json({ error: 'campaignId and customerId are required' });
    return;
  }

  console.log(`[channel-svc] Simulating lifecycle for ${customerId} via ${channel || 'unknown'}`);

  // Step 1: SENT → DELIVERED (always happens, may take 1-5s)
  await sleep(randomDelay(1000, 5000));
  const delivered = await callbackWithRetry({ campaignId, customerId, status: 'DELIVERED' });
  if (!delivered) {
    res.json({ status: 'FAILED', step: 'SENT→DELIVERED', reason: 'callback failed' });
    return;
  }

  // Step 2: DELIVERED → OPENED (80% chance, takes 5-30s)
  if (shouldHappen(0.8)) {
    await sleep(randomDelay(5000, 30000));
    const opened = await callbackWithRetry({ campaignId, customerId, status: 'OPENED' });
    if (!opened) {
      res.json({ status: 'DELIVERED', step: 'DELIVERED→OPENED', reason: 'callback failed' });
      return;
    }

    // Step 3: OPENED → READ (90% chance, takes 10-60s)
    if (shouldHappen(0.9)) {
      await sleep(randomDelay(10000, 60000));
      const read = await callbackWithRetry({ campaignId, customerId, status: 'READ' });
      if (!read) {
        res.json({ status: 'OPENED', step: 'OPENED→READ', reason: 'callback failed' });
        return;
      }

      // Step 4: READ → CLICKED (30% chance, takes 5-30s)
      if (shouldHappen(0.3)) {
        await sleep(randomDelay(5000, 30000));
        await callbackWithRetry({ campaignId, customerId, status: 'CLICKED' });
      }
    }
  }

  // Step 5: FAILED at any step (5% overall chance instead of the normal flow)
  if (shouldHappen(0.05)) {
    await sleep(randomDelay(1000, 3000));
    await callbackWithRetry({ campaignId, customerId, status: 'FAILED' });
    console.log(`[channel-svc] ${customerId} → FAILED (simulated failure)`);
  }

  console.log(`[channel-svc] ${customerId} lifecycle complete`);
  res.json({ status: 'PROCESSED', simulated: true });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`Channel Service running on port ${PORT}`);
});
