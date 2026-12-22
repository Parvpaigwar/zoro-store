import mongoose from 'mongoose';

export const REVIEW_STATUSES = ['pending', 'approved', 'rejected'];

const reviewSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    email: { type: String, required: true, select: false }, // admin only, never sent to the store
    rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
    title: { type: String, default: '' },
    body: { type: String, required: true },
    size: { type: String, default: '' },
    verified: { type: Boolean, default: false },
    status: { type: String, enum: REVIEW_STATUSES, default: 'pending' },
  },
  { timestamps: true }
);

reviewSchema.index({ product: 1, status: 1, createdAt: -1 });
reviewSchema.set('toJSON', { versionKey: false });

export default mongoose.model('Review', reviewSchema);
