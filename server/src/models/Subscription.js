import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
  plan: { type: String, enum: ['free', 'pro', 'business'], default: 'free' },
  status: { type: String, enum: ['active', 'trialing', 'past_due', 'canceled'], default: 'active' },
  billingProvider: { type: String, enum: ['simulated', 'stripe'], default: 'simulated' },
  providerCustomerId: String, providerSubscriptionId: String,
  currentPeriodStart: Date, currentPeriodEnd: Date, cancelAtPeriodEnd: { type: Boolean, default: false }
}, { timestamps: true });
schema.index({ tenantId: 1, status: 1 });
export default mongoose.model('Subscription', schema);
