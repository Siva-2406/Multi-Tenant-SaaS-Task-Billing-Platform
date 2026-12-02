import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { connectDatabase } from './src/config/database.js';
import { env } from './src/config/env.js';
import apiRouter from './src/routes/index.js';
import { notFound, errorHandler } from './src/middleware/errorHandler.js';

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin(origin, callback) {
  if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('Origin is not allowed by CORS'));
}, credentials: true }));
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

// Stripe webhook needs the raw body; mount its route before JSON parsing.
app.use('/api/v1/billing/webhook', express.raw({ type: 'application/json' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.get('/health', (_req, res) => res.json({ success: true, data: { status: 'ok', database: mongoose.connection.readyState }, message: 'Taskflow API is healthy' }));
app.use('/api/v1', apiRouter);
app.use(notFound);
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  connectDatabase().then(() => app.listen(env.port, () => console.log(`Taskflow API listening on ${env.port}`)))
    .catch((error) => { console.error('Startup failed:', error.message); process.exit(1); });
}
export default app;
