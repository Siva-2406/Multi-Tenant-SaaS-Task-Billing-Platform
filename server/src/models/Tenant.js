import mongoose from 'mongoose';
const tenantSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  plan: { type: String, enum: ['free', 'pro', 'business'], default: 'free' },
  status: { type: String, enum: ['active', 'suspended', 'deleted'], default: 'active' },
  settings: { type: mongoose.Schema.Types.Mixed, default: {} },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });
tenantSchema.index({ slug: 1 }, { unique: true });
export default mongoose.model('Tenant', tenantSchema);
