const required = ['MONGODB_URI', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key] && process.env.NODE_ENV !== 'test') throw new Error(`Missing required environment variable: ${key}`);
}
if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32 && process.env.NODE_ENV !== 'test') throw new Error('JWT_SECRET must contain at least 32 characters');
export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/taskflow_test',
  jwtSecret: process.env.JWT_SECRET || 'test-secret-that-is-at-least-32-characters',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  corsOrigins: (process.env.CORS_ORIGINS || process.env.CLIENT_URL || 'http://localhost:5173').split(',').map(v => v.trim()),
  paymentMode: process.env.PAYMENT_MODE || 'simulated',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  stripePricePro: process.env.STRIPE_PRICE_PRO || '',
  stripePriceBusiness: process.env.STRIPE_PRICE_BUSINESS || ''
};
