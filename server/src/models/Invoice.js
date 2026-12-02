import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  invoiceNumber: { type: String, required: true },
  plan: { type: String, enum: ['free', 'pro', 'business'], required: true },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'usd' },
  status: { type: String, enum: ['draft', 'open', 'paid', 'void', 'failed'], default: 'open' },
  periodStart: Date, periodEnd: Date, pdfUrl: String, paidAt: Date
}, { timestamps: true });
schema.index({ tenantId: 1, invoiceNumber: 1 }, { unique: true });
schema.index({ tenantId: 1, status: 1, createdAt: -1 });
export default mongoose.model('Invoice', schema);
