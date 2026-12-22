import mongoose from 'mongoose';

const sub = (fields) => new mongoose.Schema(fields, { _id: false });
const str = { type: String, default: '' };
const requiredStr = { type: String, required: true, trim: true };

const detailSchema = sub({ title: requiredStr, body: requiredStr });
const faqSchema = sub({ q: requiredStr, a: requiredStr });
const videoSchema = sub({ src: requiredStr, poster: str, caption: str });
const packOptionSchema = sub({
  slug: requiredStr,
  label: requiredStr,
  unitLabel: str,
  price: { type: Number, min: 0 },
  image: str,
});
const sizeSchema = sub({
  size: requiredStr,
  stock: {
    type: Number,
    default: 0,
    min: [0, 'Stock cannot be negative'],
    validate: { validator: Number.isInteger, message: 'Stock must be a whole number' },
  },
});
const sizeGuideSchema = sub({
  title: str,
  note: str,
  rows: [sub({ size: requiredStr, minKg: Number, maxKg: Number })],
  height: str,
  fitNote: str,
});

export const totalStock = (sizes) => (sizes ?? []).reduce((sum, s) => sum + (s.stock || 0), 0);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    tagline: str,
    description: str,
    category: { type: String, required: true, trim: true },
    collections: { type: [String], index: true }, // handles from data/collections.js
    price: { type: Number, required: true, min: 0 }, // INR, whole rupees
    compareAtPrice: { type: Number, min: 0 },
    unitNote: str,
    color: str,
    packLabel: str,
    swatchImages: [String],
    packOptions: [packOptionSchema],
    modelNote: str,
    images: [String],
    videos: [videoSchema],
    sizes: {
      type: [sizeSchema],
      validate: {
        validator: (v) => new Set(v.map((s) => s.size)).size === v.length,
        message: 'Each size can only be listed once',
      },
    },
    stock: { type: Number, default: 0, min: 0 }, // always the sum of sizes
    preorder: { type: Boolean, default: false },
    sizeGuide: sizeGuideSchema,
    faqs: [faqSchema],
    returnsFaqs: [faqSchema],
    highlights: [String],
    details: [detailSchema], // accordion sections on the product page
    featured: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

productSchema.pre('save', function () {
  this.stock = totalStock(this.sizes);
});

productSchema.virtual('inStock').get(function () {
  return this.stock > 0;
});
productSchema.set('toJSON', { virtuals: true, versionKey: false });

export default mongoose.model('Product', productSchema);
