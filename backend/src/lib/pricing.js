// Delivery is included in prepaid prices; cash on delivery adds a flat fee per order.
export const COD_FEE = Number(process.env.COD_FEE ?? 150);
export const MAX_QUANTITY = 10; // per product and size in one order
