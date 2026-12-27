import { site } from './site.js';

const { name, legalName, whatsapp, email, address } = site;
const contact = '[contact page](/pages/contact-us)';
const returns = '[returns page](/pages/returns)';
const operator = legalName && legalName !== name ? `${name} (operated by ${legalName})` : name;
const lines = (...items) => items.filter(Boolean);
const directContact = lines(
  whatsapp && `**WhatsApp Support:** [+${whatsapp}](https://wa.me/${whatsapp})`,
  email && `**Email:** [${email}](mailto:${email})`
);
const reachUs = `You can reach us through our ${contact}.`;

// Body items: a string is a paragraph, an array is a list.
export const policies = {
  'refund-policy': {
    title: 'Refund policy',
    dividers: true,
    sections: [
      {
        heading: 'Return, Exchange & Refund Policy',
        body: [
          `At ${name}, we take pride in the quality of our products and are committed to resolving genuine issues fairly and efficiently.`,
          "If you experience any issue with your order, we're here to help.",
        ],
      },
      {
        heading: 'Return & Support Window',
        body: [
          `Please send a request from our ${returns} within **7 days of receiving your order** if there is an issue with your purchase. You will need your order number and the email used on the order.`,
          ...directContact,
          'Requests made after the 7-day period may not be eligible for review.',
        ],
      },
      {
        heading: 'Damaged, Defective or Incorrect Items',
        body: [
          'Please inspect your order upon delivery. If you receive:',
          ['A damaged product', 'A manufacturing defect', 'The wrong item'],
          `Please tell us within **48 hours of delivery** and keep clear photos or videos of the issue. Once verified, we will work with you to provide an appropriate resolution.`,
          'Certain fabric textures, washes, fading, stitching variations, or other design elements may be intentional and should not be considered manufacturing defects.',
        ],
      },
      {
        heading: 'Size Assistance',
        body: [
          'Our products are designed with a body-fitting silhouette. We strongly recommend reviewing the [size guide](/pages/size-guide) before placing your order.',
          `If the size you received does not fit as expected, please request an exchange within **7 days of delivery**. After reviewing your request, we may offer one of the following:`,
          ['A one-time size exchange (subject to stock availability), or', 'Store credit for a future purchase.'],
          'Our team may ask for your height, weight, the size ordered, and photos of the garment being worn to better understand the fit.',
        ],
      },
      {
        heading: 'Store Credit',
        body: [
          `Where a refund or exchange is not applicable, ${name} may choose to issue store credit as a goodwill gesture. It can be used towards future purchases and is issued at our discretion.`,
        ],
      },
      {
        heading: 'Refunds',
        body: [
          'Refunds are issued for approved return requests after the returned product has been received and inspected.',
          'Orders paid online are refunded to the original payment method. For cash on delivery orders we will ask for bank account or UPI details. Refunds are processed within 10 business days of the return reaching us.',
        ],
      },
      {
        heading: 'Return Conditions',
        body: [
          'For any approved return or exchange, the product must be:',
          [
            'Unused and unwashed.',
            'In its original condition.',
            'Returned with all original tags attached.',
            'Returned in its original packaging wherever reasonably possible.',
          ],
          'Products showing signs of wear, washing, perfume, deodorant marks, body odour, stains, stretching, alterations, damage, or missing tags may not be eligible. This does not apply to faults that were present on delivery.',
        ],
      },
      {
        heading: 'Products Not Eligible',
        body: [
          'The following items are not eligible for return or refund:',
          [
            'Products marked as final sale on the product page.',
            'Customized or personalized products.',
            'Products damaged due to misuse, improper washing, or normal wear and tear after delivery.',
          ],
        ],
      },
      {
        heading: 'Change of Mind',
        body: [
          'You may ask to return an item you no longer want within 7 days of delivery if it meets the return conditions above.',
        ],
      },
      {
        heading: 'Return & Exchange Charge',
        body: [
          'A charge of **Rs. 100** applies to each return or exchange, including size exchanges.',
          'There is no charge when an item is damaged or defective, or when we sent the wrong one.',
        ],
      },
      {
        heading: 'Cancellations',
        body: [
          `Orders may be cancelled within **2 hours** of being placed. To cancel, reach us through our ${contact}.`,
          'Once order processing or shipping has begun, cancellation may no longer be possible.',
        ],
      },
      {
        heading: 'Important Information',
        body: [
          [
            'Every return, exchange, refund, or store credit request is reviewed individually.',
            'We may request photographs, videos, or additional information to verify a claim before approving a resolution.',
            'Size exchanges, where approved, are subject to stock availability.',
            'We may decline requests that do not satisfy the conditions outlined in this policy.',
            'Nothing in this policy limits your rights under applicable consumer law.',
          ],
        ],
      },
    ],
  },

  'shipping-policy': {
    title: 'Shipping policy',
    updated: '22 December 2026',
    sections: [
      {
        body: [
          `At ${name}, delivery across India is **included in the price of prepaid orders**. Cash on delivery is available for an extra **Rs. 150 per order**.`,
        ],
      },
      {
        heading: 'Shipping Timelines',
        body: [
          [
            '**Order processing:** Orders are processed within 1–2 business days.',
            '**Delivery time:** Expect delivery within 5–7 business days from the date of dispatch.',
            '**Preorders:** Preorder items ship as soon as stock reaches us, so they can take longer than the times above.',
          ],
          'Deliveries are usually made Monday to Saturday, excluding public holidays.',
        ],
      },
      {
        heading: 'Order Status',
        body: ['Use our [order tracking page](/pages/track-order) with your order number to see the latest status and courier updates.'],
      },
      {
        heading: 'Payment on Delivery',
        body: ['Please keep the order amount ready when your parcel arrives. The Rs. 150 cash on delivery charge is already part of the total shown at checkout.'],
      },
      {
        heading: 'Shipping Partners',
        body: [
          'We work with courier services to deliver your order. Unexpected delays due to weather, strikes, or remote locations may occasionally occur.',
        ],
      },
      {
        heading: 'Address Changes',
        body: [`Need to update your delivery address? Contact us within 24 hours of placing your order through our ${contact}. We can only change it before dispatch.`],
      },
      {
        heading: 'Missed Deliveries & Reattempts',
        body: ['If a delivery is missed, the courier will usually attempt it again. If delivery is unsuccessful, the package is returned to us.'],
      },
      { heading: 'Customer Support', body: directContact.length ? directContact : [reachUs] },
    ],
  },

  'privacy-policy': {
    title: 'Privacy policy',
    updated: '22 December 2026',
    sections: [
      {
        body: [
          `This Privacy Policy describes how ${operator} ("we", "us", or "our") collects, uses, and discloses your personal information when you visit this website or place an order (the "Services").`,
          'Please read it carefully. If you do not agree with it, please do not use the Services.',
        ],
      },
      {
        heading: 'Information You Give Us',
        body: [
          [
            '**Orders:** your name, email, phone number, delivery address, and the items and sizes you order.',
            '**Returns and exchanges:** your order number, email, reason, and any details you add.',
            '**Reviews:** your name, email, rating, review text, and size. Your name and review are shown publicly once approved. Your email is not.',
            '**Stock alerts and newsletter:** your email address, and the product and size you asked about.',
            '**Support:** anything you choose to tell us when you contact us.',
          ],
          'We do not offer customer accounts, and we never ask for your card number, UPI PIN or bank password. Online payments are made through Razorpay, or by UPI with details we send you on WhatsApp. If you are owed a refund on a cash on delivery order, we will ask for the bank or UPI details needed to send it.',
        ],
      },
      {
        heading: 'Information Collected Automatically',
        body: [
          'Our servers receive standard technical information such as your IP address and browser type, which we use to run the site and prevent abuse.',
          "Your cart is saved in your own browser's local storage so it is still there when you return. You can remove it by clearing your browser data. We do not use advertising or analytics cookies.",
          'Our fonts are loaded from Google Fonts, so Google receives your IP address when a page loads.',
        ],
      },
      {
        heading: 'How We Use Your Information',
        body: [
          [
            'To process, deliver, and support your orders, returns, and exchanges.',
            'To send stock alerts or newsletters you asked for. You can ask us to stop at any time.',
            'To publish and moderate reviews.',
            'To detect and prevent fraud, abuse, and security issues.',
            'To meet our legal and tax obligations.',
          ],
        ],
      },
      {
        heading: 'How We Share Information',
        body: [
          'We do not sell your personal information. We share it only:',
          [
            'With Razorpay, when you pay through it.',
            'With WhatsApp, when you send us your order there.',
            'With Shiprocket and its courier partners, who need your name, phone number, address, and the amount to collect.',
            'With service providers who host our website and store its data for us.',
            'When required by law, or to protect our rights and the rights of our customers.',
            'In connection with a merger or sale of the business.',
          ],
        ],
      },
      {
        heading: 'Third Party Websites and Links',
        body: ['Our site may link to websites operated by others. We are not responsible for their privacy practices, so please review their policies.'],
      },
      {
        heading: "Children's Data",
        body: ['The Services are not intended for children, and we do not knowingly collect their personal information. A parent or guardian may contact us to have such information deleted.'],
      },
      {
        heading: 'Security and Retention',
        body: [
          'No security measures are perfect, and we cannot guarantee complete security. We keep personal information for as long as needed to provide the Services, meet legal obligations, resolve disputes, and enforce our policies.',
        ],
      },
      {
        heading: 'Your Rights',
        body: [
          'Subject to applicable law, you may ask us to:',
          [
            'Give you access to the personal information we hold about you.',
            'Correct or delete it.',
            'Stop using it where we rely on your consent.',
          ],
          'We may need to verify your identity before acting on a request.',
        ],
      },
      {
        heading: 'Changes to This Policy',
        body: ['We may update this Privacy Policy from time to time. We will post the revised version here and update the date above.'],
      },
      {
        heading: 'Contact',
        body: lines(
          `For questions, complaints, or requests about your personal information, please use our ${contact}.`,
          ...directContact,
          address && `**Address:** ${address}`
        ),
      },
    ],
  },

  'terms-of-service': {
    title: 'Terms of service',
    updated: '22 December 2026',
    sections: [
      {
        heading: 'Overview',
        body: [
          `This website is operated by ${operator}. The terms "we", "us" and "our" refer to ${name}. By visiting our site or purchasing from us, you agree to these Terms of Service and to the policies linked here.`,
          'If you do not agree to these terms, please do not use the website.',
        ],
      },
      {
        heading: 'Section 1 - Online Store Terms',
        body: [
          'You confirm that you are at least the age of majority where you live, or that a parent or guardian has agreed to your use of this site.',
          'You may not use our products or site for any illegal or unauthorized purpose, or transmit any malicious code.',
        ],
      },
      {
        heading: 'Section 2 - Orders and Acceptance',
        body: [
          'We may refuse, limit, or cancel an order, for example where stock is unavailable, a price is clearly wrong, or the order appears fraudulent. If we do, we will try to contact you using the details on the order.',
          `You agree to provide current, complete, and accurate contact and delivery information. Cancellations are covered in our [refund policy](/policies/refund-policy).`,
        ],
      },
      {
        heading: 'Section 3 - Prices and Payment',
        body: [
          'Prices are shown in Indian Rupees and may change without notice. A change does not affect orders already accepted.',
          'You can pay online, through Razorpay or with the payment details we send you on WhatsApp, with delivery included, or by cash on delivery for an extra Rs. 150 per order.',
        ],
      },
      {
        heading: 'Section 4 - Products',
        body: [
          'We make every effort to display colours and images accurately, but cannot guarantee how your screen shows them. Product descriptions and availability may change at any time.',
          'Sizes in our [size guide](/pages/size-guide) are recommendations based on body weight and height.',
        ],
      },
      {
        heading: 'Section 5 - Shipping, Returns and Exchanges',
        body: ['Please see our [shipping policy](/policies/shipping-policy) and [refund policy](/policies/refund-policy).'],
      },
      {
        heading: 'Section 6 - Reviews and Other Submissions',
        body: [
          'Reviews must be honest and your own. By submitting one, you allow us to publish it on our site. We check reviews before publishing and may reject or remove content that is unlawful, offensive, misleading, or infringes the rights of others.',
        ],
      },
      {
        heading: 'Section 7 - Third-Party Links',
        body: ['Links on this site may lead to websites that are not affiliated with us. We are not responsible for their content, products, or practices.'],
      },
      {
        heading: 'Section 8 - Personal Information',
        body: ['Your personal information is handled as described in our [privacy policy](/policies/privacy-policy).'],
      },
      {
        heading: 'Section 9 - Errors and Omissions',
        body: ['The site may occasionally contain errors in descriptions, prices, offers, or availability. We may correct them, and may cancel an affected order.'],
      },
      {
        heading: 'Section 10 - Prohibited Uses',
        body: [
          'You may not use the site or its content to break the law, infringe the rights of others, harass or abuse anyone, submit false information, spread malicious code, collect the personal information of others, or interfere with the security of the site.',
        ],
      },
      {
        heading: 'Section 11 - Disclaimer and Limitation of Liability',
        body: [
          'The site is provided "as is" and "as available". We do not guarantee that it will be uninterrupted, secure, or error-free.',
          `To the maximum extent permitted by law, ${name} is not liable for indirect, incidental, or consequential losses arising from your use of the site or products. Nothing in these terms limits rights that cannot be excluded under applicable consumer law.`,
        ],
      },
      {
        heading: 'Section 12 - Indemnification',
        body: [`You agree to indemnify ${name} against third-party claims arising from your breach of these terms or your violation of any law.`],
      },
      {
        heading: 'Section 13 - Severability and Entire Agreement',
        body: ['If any part of these terms is found unenforceable, the rest remains in effect. These terms and our posted policies are the entire agreement between you and us about your use of the site.'],
      },
      {
        heading: 'Section 14 - Termination',
        body: ['You may stop using the site at any time. We may restrict access if you breach these terms. Obligations from before termination continue to apply.'],
      },
      { heading: 'Section 15 - Governing Law', body: ['These terms are governed by the laws of India.'] },
      {
        heading: 'Section 16 - Changes to These Terms',
        body: ['We may update these terms by posting changes on this page. Continued use of the site after a change means you accept it.'],
      },
      { heading: 'Section 17 - Contact Information', body: lines(reachUs, ...directContact, address && `**Address:** ${address}`) },
    ],
  },
};
