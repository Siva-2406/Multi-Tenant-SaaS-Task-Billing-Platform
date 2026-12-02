import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  taskId: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, maxlength: 3000 },
  editedAt: Date
}, { timestamps: true });
schema.index({ tenantId:  1, taskId: 1, createdAt: 1 });
export default mongoose.model('Comment', schema);
