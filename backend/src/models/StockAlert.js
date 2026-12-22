import mongoose from 'mongoose';

const stockAlertSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    size: { type: String, required: true },
    email: { type: String, required: true },
  },
  { timestamps: true }
);

stockAlertSchema.index({ product: 1, size: 1, email: 1 }, { unique: true });

export default mongoose.model('StockAlert', stockAlertSchema);
