// Catalogue seed. Add or edit products here (or in the admin panel) and run `npm run seed`.
const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const photo = (name) => `/images/products/${name}.webp`;
const media = (name) => `/media/${name}.webp`;
const video = (id, caption = '') => ({ src: `/videos/${id}.mp4`, poster: `/videos/${id}.jpg`, caption });
const stockFor = (available) => SIZES.map((size) => ({ size, stock: available.includes(size) ? 25 : 0 }));
const IN_STOCK = stockFor(SIZES);
const SOLD_OUT = stockFor([]);

const weights = (...ranges) => ranges.map(([minKg, maxKg], i) => ({ size: SIZES[i], minKg, maxKg }));
const slimGuide = (title) => ({
  title,
  note: 'Between sizes? Size down for a more fitted look.',
  rows: weights([50, 59], [60, 68], [69, 76], [77, 85], [86, 100]),
  height: 'Fits 160–195 cm',
  fitNote: 'True to size · Slim fit',
});

const deliveryFaqs = [
  {
    q: 'Is delivery free?',
    a: 'Yes. Delivery across India is included in the price when you pay online. Cash on delivery adds Rs. 150 per order.',
  },
  {
    q: 'How long does delivery take?',
    a: 'Orders are packed in 1–2 business days and usually arrive 5–7 business days after dispatch, depending on your location.',
  },
];
const brandFaq = { q: 'Where is the brand based?', a: 'We are a homegrown Indian brand.' };

const cottonFaqs = [
  ...deliveryFaqs,
  {
    q: 'How does the fit feel?',
    a: 'It is a body-fitted cut: close on the chest and arms, relaxed through the midsection. If you prefer more room, size up.',
  },
  {
    q: 'Is it breathable for daily wear?',
    a: 'Yes, the cotton + elastane blend is soft, breathable, and comfortable enough for all-day wear while still giving stretch.',
  },
  {
    q: 'Is it good for workouts?',
    a: 'Yes. Designed for both gym sessions and everyday wear. The breathable stretch fabric moves with you, while the fitted cut keeps you looking sharp all day.',
  },
  {
    q: 'Will it lose shape after washing?',
    a: 'The elastane helps the fabric recover its shape. Wash cold, inside out, and dry in shade to keep it looking its best.',
  },
  brandFaq,
];

const returnsFaqs = [
  {
    q: 'What is your return policy?',
    a: 'You can request a return or exchange within 7 days of delivery. Items must be unused, unwashed and in their original packaging.',
  },
  { q: 'Do you offer size exchanges?', a: 'Yes, subject to the new size being in stock.' },
  {
    q: 'How do I start a return?',
    a: 'Submit a request on our Returns & Exchanges page with your order number and email.',
  },
  {
    q: 'Are there any charges?',
    a: 'None if the item is defective or we sent the wrong one. For other returns a return-shipping fee may apply, and we tell you the amount before you confirm.',
  },
  { q: 'What if I receive a wrong or defective product?', a: 'We replace it or refund you at no extra cost.' },
  { q: 'How long do refunds take?', a: 'Refunds are processed within 10 business days of the return reaching us.' },
];

const teeDescription = `The perfect fitted tee: close where it should be, relaxed where it matters.

A clean crew-neck T-shirt made for everyday wear. It follows the chest and arms, stays easy through the midsection, and has no loud graphics or oversized branding, so it works with jeans, cargos and trousers or under a jacket.

Combed cotton keeps it soft and breathable. A touch of elastane adds stretch, so it moves with you and comes back to shape.

Key Features:
• Fitted through the chest and arms, relaxed through the midsection
• 95% combed cotton, 5% elastane
• 200–220 GSM single jersey stretch fabric
• Bio-washed for a smoother, softer feel
• Rib-knit crew neck and durable stitching
• Minimal design with no graphics
• Checked for quality before dispatch

Materials:
95% Combed Cotton, 5% Elastane. Single jersey stretch, 200–220 GSM.

Care:
Machine wash cold, inside out, with similar colours. Dry in shade. Do not bleach.`;

const blackTee = ['img-1', 'img-2', 's3'].map(photo);
const whiteTee = ['img-3', 'img-4', 'img-5'].map(photo);
const whiteTeeAlt = ['img-3', 'img-5', 'img-4'].map(photo);
const whiteSwatches = [media('333dd'), media('img-5-3bdb61d3-595d-4620-b539-c391c0d5adfe')];
const blackSwatches = [media('slimfit-1'), media('img-2-8e89e5a3-4b13-4478-ad80-84e4cdb74dcb')];

const single = {
  slug: 'perfect-fit-tee',
  label: '1 Tee',
  unitLabel: '₹599/tee',
  price: 599,
  image: blackSwatches[0],
};
const twoPack = {
  slug: 'perfect-fit-tee-2-pack',
  label: '2 Pack',
  unitLabel: '₹600/tee',
  price: 1200,
  image: media('rgvtb-1'),
};
const threePack = {
  slug: 'perfect-fit-tee-3-pack',
  label: '3 Pack',
  unitLabel: '₹600/tee',
  price: 1800,
  image: photo('hdhdhd'),
};
const fourPack = {
  slug: 'perfect-fit-tee-4-pack',
  label: '4 Pack',
  unitLabel: '₹600/tee',
  price: 2400,
  image: media('grbvt53rb'),
};

const teeVideos = [
  '4723453aec5541adb5375c423c2bb155',
  'd125e2caf5564b4daa445311099ccca4',
  '6edcc435853e40018a2ae56b94d0d66a',
  'dea2e20b26c844c0b68107642470f6b4',
].map((id) => video(id));
const captionedTeeVideos = (firstId) => [
  video(firstId, 'Makes average physiques look aesthetic'),
  video('19adaebbb0fa4e62872365d5e3161813', 'Fitted chest & arms, relaxed midsection'),
  video('3a8ddec5bfae4f3484b65e8f9e7f55da', 'Premium quality without the premium price'),
];

const base = {
  tagline: 'Physique Enhancing',
  modelNote: 'Model is 5\'10" 72kg wearing M',
  returnsFaqs,
  featured: true,
  active: true,
};
const tee = {
  ...base,
  category: 'T-Shirts',
  collections: ['all', 'essentials', 'limited-drop', 'tshirts'],
  description: teeDescription,
  sizeGuide: slimGuide('Slim fit tee'),
  faqs: cottonFaqs,
};

export default [
  {
    ...tee,
    name: 'PERFECT FIT TEE',
    slug: 'perfect-fit-tee',
    price: 599,
    compareAtPrice: 799,
    unitNote: '',
    color: 'BLACK',
    swatchImages: [blackSwatches[0]],
    packOptions: [single, twoPack, threePack],
    images: [blackSwatches[0], ...blackTee],
    videos: teeVideos,
    sizes: IN_STOCK,
    sortOrder: 0,
  },
  {
    ...tee,
    name: 'PERFECT FIT TEE WHITE',
    slug: 'perfect-fit-tee-white',
    price: 599,
    compareAtPrice: 799,
    unitNote: '',
    color: 'WHITE',
    swatchImages: [whiteSwatches[0]],
    packOptions: [{ ...single, slug: 'perfect-fit-tee-white', image: whiteSwatches[0] }, twoPack, threePack],
    images: [whiteSwatches[0], ...whiteTee],
    videos: [],
    sizes: IN_STOCK,
    sortOrder: 0.5,
  },
  {
    ...tee,
    name: 'PERFECT FIT TEE 2-PACK',
    slug: 'perfect-fit-tee-2-pack',
    price: 1200,
    compareAtPrice: 1598,
    unitNote: 'Rs. 600 per tee',
    packOptions: [single, twoPack, threePack],
    images: [photo('rgvtb'), ...blackTee, ...whiteTee],
    videos: teeVideos,
    sizes: IN_STOCK,
    sortOrder: 1,
  },
  {
    ...tee,
    name: 'PERFECT FIT TEE 3-PACK',
    slug: 'perfect-fit-tee-3-pack',
    price: 1800,
    compareAtPrice: 2397,
    unitNote: 'Rs. 600 per tee',
    packOptions: [single, twoPack, threePack],
    images: [photo('hdhdhd'), ...blackTee, ...whiteTee, photo('iiuiu')],
    videos: teeVideos,
    sizes: IN_STOCK,
    sortOrder: 2,
  },
  {
    ...base,
    name: 'PERFECT FIT HENLEY',
    slug: 'perfect-fit-henley',
    category: 'Henleys',
    collections: ['all', 'essentials', 'limited-drop'],
    price: 1499,
    color: 'Black',
    swatchImages: [media('blackhenleyprofileportrait')],
    images: ['eg54g4g', 'henley-side-1-2', 'henley-full-body-2', 'henley-side-2-2', 'close-up-henley'].map(photo),
    videos: teeVideos,
    sizes: IN_STOCK,
    preorder: true,
    description: `The perfect balance of fit, comfort and everyday style.

Introducing the ZORO Cotton Rib Henley. A modern essential designed to elevate your everyday wardrobe with a flattering silhouette and timeless appeal.

Crafted from a premium 92% Cotton and 8% Elastane blend, the fabric combines the natural softness and breathability of cotton with added stretch for a comfortable, flexible fit. Its distinctive ribbed texture adds depth and structure, while the fitted silhouette enhances your chest, shoulders and arms.

Finished with a classic Henley neckline, this piece brings together effortless style and a physique-enhancing fit. Wear it on its own or layer it for a clean, elevated look.

Key Features:
• Physique-enhancing athletic fit
• Premium cotton-rich ribbed fabric
• 92% Cotton / 8% Elastane blend
• Soft, breathable and stretchable construction
• Classic Henley neckline with button detailing
• Ribbed texture for a premium, structured look
• Designed to accentuate the chest, shoulders and arms
• Perfect for everyday wear and casual styling

Materials:
92% Cotton, 8% Elastane. A premium cotton-rich blend offering natural softness, breathability and comfortable stretch.`,
    sizeGuide: slimGuide('RIBBED COTTON HENLEY'),
    faqs: [
      ...deliveryFaqs,
      {
        q: 'How does the Henley fit?',
        a: 'It features a fitted athletic silhouette designed to enhance your chest, shoulders and arms while maintaining a comfortable fit around the midsection. If you prefer a more relaxed fit, we recommend sizing up.',
      },
      {
        q: 'What material is it made from?',
        a: 'Our Cotton Rib Henley is crafted from a premium 92% Cotton and 8% Elastane blend, combining natural softness and breathability with comfortable stretch.',
      },
      {
        q: 'Is the fabric stretchable?',
        a: 'Yes. The 8% Elastane provides added flexibility, allowing the fabric to stretch comfortably and move with your body.',
      },
      {
        q: 'Is the fabric breathable?',
        a: 'Yes. Its cotton-rich construction offers natural breathability and softness, making it comfortable for everyday wear.',
      },
      {
        q: 'Can I wear it casually?',
        a: 'Absolutely. The classic Henley neckline and ribbed texture make it easy to style with jeans, cargos, trousers and everyday bottoms.',
      },
      brandFaq,
    ],
    sortOrder: 3,
  },
  {
    ...base,
    name: 'PERFECT FIT QUARTER ZIP',
    slug: 'perfect-fit-quarter-zip',
    category: 'Quarter Zips',
    collections: ['all', 'essentials', 'limited-drop'],
    price: 1499,
    color: 'Black Athletic Fit',
    swatchImages: [photo('evtrg'), media('second-image')],
    images: ['evtrg', 'eyy5454y', 'new-side', 'blackqzip4', 'rvgrg', 'hhh'].map(photo),
    videos: [
      '9166323781414c45a10602aedf083c8c',
      'bd3959b96aba407c991e6a1d725e3449',
    ].map((id) => video(id)),
    sizes: SOLD_OUT,
    preorder: true,
    description: `Built to move. Designed to stand out.

Meet the ZORO Athletic Quarter Zip. A modern performance essential designed to elevate your everyday look while keeping you comfortable through every movement.

Crafted from a premium Nylon + Spandex blend, it delivers a lightweight, flexible feel with a smooth finish and sleek athletic silhouette. The structured fit enhances your upper body while allowing unrestricted movement.

Whether you're heading to the gym, stepping out, or layering up, this is the one piece that effortlessly brings performance and style together.

Key Features:
• Athletic fit designed to enhance your physique
• Premium Nylon + Spandex stretch fabric
• Lightweight construction for everyday comfort
• Quarter-zip neckline for adjustable styling
• Flexible fabric that moves with your body
• Clean, minimal design for versatile styling
• Ideal for training, travel and everyday wear

Materials:
Premium Nylon + Spandex blend for flexibility, a smooth feel and comfortable movement.`,
    sizeGuide: slimGuide('Fitted quarter zips'),
    faqs: [
      ...deliveryFaqs,
      {
        q: 'How does the Q-Zip fit?',
        a: 'It features an athletic fit designed to sit comfortably on your upper body while allowing natural movement. If you prefer a more relaxed fit, we recommend sizing up.',
      },
      {
        q: 'What material is it made from?',
        a: 'Our Q-Zips are made using a premium Nylon + Spandex blend, offering a smooth feel, flexibility and comfortable stretch.',
      },
      {
        q: 'Can I wear it to the gym?',
        a: 'Absolutely. Its flexible construction and athletic fit make it suitable for gym sessions, training and everyday activities.',
      },
      {
        q: 'Can I wear it casually?',
        a: 'Definitely. Its minimal design makes it easy to style with joggers, cargos and everyday bottoms.',
      },
      {
        q: 'Is the fabric stretchable?',
        a: 'Yes. The Spandex blend provides flexibility and stretch, allowing comfortable movement without feeling restrictive.',
      },
      brandFaq,
    ],
    sortOrder: 4,
  },
  {
    ...base,
    name: 'RIB TANK 3-PACK',
    slug: 'rib-tank-3-pack',
    category: 'Tanks',
    collections: ['all', 'essentials', 'limited-drop', 'tanks'],
    price: 1799,
    unitNote: 'Rs. 599 per tank',
    color: 'BLACK WHITE GREY',
    packLabel: 'Pack of 3',
    swatchImages: ['tvtr53', 'ns3', '555555777777'].map(media),
    images: [
      'out-pdp',
      '333-a0397d77-4f91-4c08-966f-84754d90762d',
      'effe',
      'pdpimg3',
      '333-1',
      'eee',
      'ribtexture',
    ].map(photo),
    videos: [
      video('0334f4a4aced4eceab9c2f8cd50e7372', 'Makes average physiques look aesthetic'),
      video('2ac7376ab8434a098e9fbaf06267e923', 'High chest & back fit that looks unfairly good'),
      video('e8502c9e79b341b4b78342e8204fc08a', 'Keeps its shape, wash after wash'),
    ],
    sizes: stockFor(['S', 'M', 'L']),
    description: `Built to sculpt, support, and perform. This compression tank is engineered to hug your physique, enhance muscle definition, and keep you cool whether you're training hard or styling it casually.

It’s not just about looks. The stretch fabric moves with your body and keeps you dry throughout the day.

Key Features:
• Body-hugging compression fit that enhances physique
• Sweat-wicking fabric to keep you dry and fresh
• 4-way stretch for unrestricted movement
• Lightweight, second-skin feel
• Shape-retaining structure that doesn’t loosen over time

Materials:
Premium Cotton + Elastane blend for breathability, comfort, stretch, and long-lasting fit.`,
    sizeGuide: {
      title: 'RIB TANKS',
      note: 'Stuck between two sizes? Go with the smaller one.',
      rows: weights([46, 54], [55, 68], [69, 83], [84, 95], [96, 113]),
      height: 'Fits 160–190 cm',
      fitNote: 'True to size · Fitted cut',
    },
    faqs: cottonFaqs,
    sortOrder: 5,
  },
  {
    ...tee,
    name: 'PERFECT FIT TEE 4-PACK',
    slug: 'perfect-fit-tee-4-pack',
    price: 2400,
    compareAtPrice: 3196,
    unitNote: 'Rs. 600 per tee',
    packOptions: [single, twoPack, fourPack],
    images: [photo('rtgt'), ...blackTee, ...whiteTee],
    videos: teeVideos,
    sizes: IN_STOCK,
    sortOrder: 6,
  },
  {
    ...tee,
    name: 'PERFECT FIT TEE 2-PACK BLACK',
    slug: 'perfect-fit-tee-2-pack-black',
    price: 1200,
    compareAtPrice: 1598,
    unitNote: 'Rs. 600 per tee',
    packOptions: [single, twoPack, threePack],
    images: [photo('egtrgt5'), ...blackTee],
    videos: teeVideos,
    sizes: SOLD_OUT,
    sortOrder: 7,
  },
  {
    ...tee,
    name: 'PERFECT FIT TEE 2-PACK WHITE',
    slug: 'perfect-fit-tee-2-pack-white',
    price: 1200,
    compareAtPrice: 1598,
    unitNote: 'Rs. 600 per tee',
    color: 'WHITE',
    packLabel: 'Pack of 2',
    swatchImages: whiteSwatches,
    images: [photo('rtgty'), ...whiteTeeAlt],
    videos: captionedTeeVideos('26cd6f0a6e5d4a19acac5f18b76146b0'),
    sizes: SOLD_OUT,
    sortOrder: 8,
  },
  {
    ...tee,
    name: 'PERFECT FIT TEE 4-PACK BLACK',
    slug: 'perfect-fit-tee-4-pack-black',
    price: 2400,
    compareAtPrice: 3196,
    unitNote: 'Rs. 600 per tee',
    color: 'BLACK',
    packLabel: 'Pack of 4',
    swatchImages: blackSwatches,
    images: [photo('rgvbtbv'), ...blackTee],
    videos: captionedTeeVideos('3aa0bae83ec747f7bdf40f7776915c8e'),
    sizes: SOLD_OUT,
    sortOrder: 9,
  },
  {
    ...tee,
    name: 'PERFECT FIT TEE 4-PACK WHITE',
    slug: 'perfect-fit-tee-4-pack-white',
    price: 2400,
    compareAtPrice: 3196,
    unitNote: 'Rs. 600 per tee',
    color: 'WHITE',
    packLabel: 'Pack of 4',
    swatchImages: whiteSwatches,
    images: [photo('hbtb'), ...whiteTeeAlt],
    videos: captionedTeeVideos('3aa0bae83ec747f7bdf40f7776915c8e'),
    sizes: SOLD_OUT,
    sortOrder: 10,
  },
];
