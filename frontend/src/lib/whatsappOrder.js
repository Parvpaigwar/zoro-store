import { site } from '../config/site.js';
import { formatPrice } from './api.js';

// Link that opens a WhatsApp chat with the store, with the whole order already typed in.
export function whatsappOrderUrl(order) {
  const { customer: c, shippingAddress: a } = order;
  const cod = order.paymentMethod === 'cod';
  const text = [
    `Hi ${site.name}, I want to confirm my order.`,
    '',
    `*Order:* ${order.orderNumber}`,
    ...order.items.map((i) => `- ${i.name}, size ${i.size} x ${i.quantity} = ${formatPrice(i.price * i.quantity)}`),
    ...(order.codFee ? [`Cash on delivery charge: ${formatPrice(order.codFee)}`] : []),
    `*Total:* ${formatPrice(order.total)}`,
    `*Payment:* ${cod ? 'Cash on delivery' : 'Prepaid, please send me the payment details'}`,
    '',
    `*Name:* ${c.name}`,
    `*Mobile:* ${c.phone}`,
    `*Email:* ${c.email}`,
    `*Address:* ${[a.line1, a.line2, a.city, `${a.state} ${a.pincode}`].filter(Boolean).join(', ')}`,
  ].join('\n');
  return `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`;
}
