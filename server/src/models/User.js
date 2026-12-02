import mongoose from 'mongoose';
const userSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['Owner', 'Admin', 'Member'], default: 'Member' },
  status: { type: String, enum: ['active', 'invited', 'disabled'], default: 'active' },
  lastLoginAt: Date, inviteTokenHash: String, inviteExpiresAt: Date
}, { timestamps: true });
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });
userSchema.index({ tenantId: 1, role: 1, status: 1 });
export default mongoose.model('User', userSchema);
