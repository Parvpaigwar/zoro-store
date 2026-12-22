import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    image: String,
    size: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const trackingEventSchema = new mongoose.Schema(
  { date: String, activity: String, location: String, label: String },
  { _id: false }
);

// payment_pending: online order waiting for payment. returned: parcel came back undelivered.
export const ORDER_STATUSES = ['payment_pending', 'placed', 'confirmed', 'shipped', 'delivered', 'returned', 'cancelled'];

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    items: { type: [orderItemSchema], validate: (v) => v.length > 0 },
    customer: {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, trim: true, lowercase: true },
      phone: { type: String, required: true, trim: true },
    },
    shippingAddress: {
      line1: { type: String, required: true },
      line2: String,
      city: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, required: true },
    },
    subtotal: { type: Number, required: true },
    shipping: { type: Number, default: 0 }, // delivery is free on every order
    total: { type: Number, required: true },
    codFee: { type: Number, default: 0 },
    paymentMethod: { type: String, enum: ['cod', 'prepaid'], default: 'cod' },
    payment: {
      // refund_due: money was received for an order that was cancelled
      status: { type: String, enum: ['pending', 'paid', 'refund_due', 'refunding', 'refunded'], default: 'pending' },
      razorpayOrderId: { type: String, index: true, sparse: true },
      razorpayPaymentId: String,
      paidAt: Date,
    },
    status: { type: String, enum: ORDER_STATUSES, default: 'placed' },
    shipment: {
      srOrderId: String,
      shipmentId: String,
      awb: { type: String, index: true, sparse: true },
      courier: String,
      pickupRequested: Boolean,
      busyUntil: Date, // stops two admins booking the same parcel
      status: String,
      statusId: Number,
      etd: String,
      events: { type: [trackingEventSchema], default: undefined },
      syncedAt: Date,
    },
    checkoutKey: { type: String, unique: true, sparse: true }, // makes a retried checkout return the same order
    deliveredAt: Date, // starts the return window
  },
  { timestamps: true }
);

orderSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    delete ret.checkoutKey;
    if (ret.shipment) delete ret.shipment.busyUntil;
    return ret;
  },
});

export default mongoose.model('Order', orderSchema);
