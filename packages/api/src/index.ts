import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import authRoutes from './routes/auth';
import businessRoutes from './routes/businesses';
import uploadRoutes from './routes/uploads';
import discoveryRoutes from './routes/discovery';
import metricsRoutes from './routes/metrics';
import segmentRoutes from './routes/segments';
import campaignRoutes from './routes/campaigns';
import receiptRoutes from './routes/receipt';
import analyticsRoutes from './routes/analytics';
import autoPipelineRoutes from './routes/autoPipeline';
import campaignDetailsRoutes from './routes/campaignDetails';
import insightPipelineRoutes from './routes/insightPipeline';
import attributionRoutes from './routes/attribution';
import dashboardRoutes from './routes/dashboard';
import { errorHandler } from './middleware/errorHandler';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(helmet());
app.use(morgan('dev'));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/businesses', businessRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/businesses', discoveryRoutes);
app.use('/api/businesses', metricsRoutes);
app.use('/api/businesses', segmentRoutes);
app.use('/api/businesses', campaignRoutes);
app.use('/api/businesses', analyticsRoutes);
app.use('/api/businesses', autoPipelineRoutes);
app.use('/api/businesses', campaignDetailsRoutes);
app.use('/api/businesses', insightPipelineRoutes);
app.use('/api/businesses', attributionRoutes);
app.use('/api/businesses', dashboardRoutes);
app.use('/api/receipt', receiptRoutes);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`CRM API running on port ${PORT}`);
});
