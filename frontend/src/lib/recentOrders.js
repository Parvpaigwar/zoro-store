const KEY = 'zoro-orders';

export function recentOrders() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(v) ? v.filter((n) => typeof n === 'string') : [];
  } catch {
    return [];
  }
}

// Order numbers placed on this device, newest first, so customers can find them again.
export function rememberOrder(orderNumber) {
  try {
    localStorage.setItem(KEY, JSON.stringify([orderNumber, ...recentOrders().filter((n) => n !== orderNumber)].slice(0, 5)));
  } catch {
    /* storage unavailable */
  }
}
