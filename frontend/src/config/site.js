// Everything brand- or business-specific lives here.
export const site = {
  name: 'ZORO STORE',
  shortName: 'ZORO',
  // TODO(owner): fill these in. While empty, the UI hides the matching link/button.
  // Also turns on ordering over WhatsApp. Digits with country code, e.g. '919876543210'
  whatsapp: import.meta.env.VITE_WHATSAPP || '918357053459',
  email: '',
  instagram: '', // full URL
  waitlist: '', // full URL
  legalName: 'ZORO STORE', // registered business name, used in the policies
  address: '',
  announcements: [
    'FREE DELIVERY ACROSS INDIA ON PREPAID ORDERS',
    'RETURNS ACCEPTED WITHIN 7 DAYS OF DELIVERY',
    'CASH ON DELIVERY ACCEPTED',
  ],
  nav: [
    { label: 'NEW ARRIVALS', to: '/collections/essentials' },
    { label: 'LIMITED DROP', to: '/collections/limited-drop', badge: 'New' },
    { label: 'TANKS', to: '/products/rib-tank-3-pack' },
    { label: 'TEES', to: '/products/perfect-fit-tee' },
    { label: 'ABOUT US', to: '/pages/about-us' },
  ],
};
