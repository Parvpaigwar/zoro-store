import mongoose from 'mongoose';

export const RETURN_STATUSES = ['requested', 'approved', 'rejected', 'completed'];

const returnRequestSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true },
    email: { type: String, required: true },
    type: { type: String, enum: ['return', 'exchange'], required: true },
    exchangeSize: { type: String, default: '' },
    reason: { type: String, required: true },
    details: { type: String, default: '' },
    status: { type: String, enum: RETURN_STATUSES, default: 'requested' },
  },
  { timestamps: true }
);

returnRequestSchema.set('toJSON', { versionKey: false });

export default mongoose.model('ReturnRequest', returnRequestSchema);
