# ZORO STORE

Online store for fitted men's essentials: React storefront, Django + PostgreSQL API, and an admin panel. Product details and pricing are in [docs/PRODUCT.md](docs/PRODUCT.md).

```
zoro-store/
├── backend/            Django REST Framework API (Python 3.13)
│   ├── config/         settings, main URL list
│   ├── store/          all database tables (models, migrations), setup commands, tests
│   ├── core/           shared code: errors, input cleaning, rate limits, calls to other services
│   ├── catalog/        products, collections, stock alerts, photo uploads
│   │   └── data/       products.json (catalogue seed), collections.json
│   ├── orders/         checkout, Razorpay, Shiprocket, webhooks, returns
│   ├── reviews/        product reviews, ratings, CSV import
│   ├── accounts/       admin sign-in and team (AdminView, SuperAdminView)
│   ├── dashboard/      admin figures and the Database page
│   ├── pages/          health check, newsletter, images, the built React apps
│   └── public/images/  product images (served at /images)
│                       In each app: urls.py (addresses) → views.py (shop) and admin_views.py (admin panel)
│                       An order: orders/checkout.py → stock.py → payments.py → delivery.py
├── frontend/           React + Vite storefront
│   ├── public/         media/ and videos/
│   └── src/config/     site.js (menus, contact details), policies.js
├── admin/              React + Vite admin panel
├── deploy/, Dockerfile, fly.toml   everything in one container
└── docs/PRODUCT.md
```

## Run it

Needs Node 20, Python 3.13 and a running PostgreSQL 14 or newer.

```bash
npm install
cp backend/.env.example backend/.env   # set JWT_SECRET, ADMIN_EMAIL and ADMIN_PASSWORD
npm run dev        # API :5000 · storefront http://localhost:5173 · admin http://localhost:5174
npm test           # API tests, in their own temporary database
```

The first start installs the Python packages, creates the database `zoro_store`, adds the products and creates the super admin. Data is kept between restarts. To use another database, such as Supabase, set `DATABASE_URL` in `backend/.env`.

## Photos and videos

With the three `CLOUDINARY_*` settings, uploads from the admin panel go to Cloudinary, into the folder `zoro-store`. Without them, photos are kept on the server's own disk and video upload is off. To move the existing product photos and videos, run `python manage.py move_media` in `backend/`; the originals stay.

## Adding a product

Use **Products > New** in the admin panel. To add it to the starting catalogue instead, put images in `backend/public/images/products/` and an entry in `backend/catalog/data/products.json`, then run `npm run seed`. Seeding adds new products and never overwrites existing ones unless you run `npm run seed -- --force`.

## Prices and payment

Prices include GST and prepaid delivery. Cash on delivery adds `COD_FEE` (Rs. 150) per order. If you change it, also change the Rs. 150 mentioned in the storefront texts.

**Razorpay:** set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in `backend/.env`. Without the keys, orders go to WhatsApp: set `whatsapp` in `frontend/src/config/site.js`. The order is saved first, then WhatsApp opens with its details; record prepaid payments with **Payment received** on the order in the admin panel. With neither set, checkout offers cash on delivery only. Webhook: `https://<domain>/api/webhooks/payments` with `payment.authorized`, `payment.captured` and `order.paid`. Unpaid orders hold stock for 30 minutes.

**Shiprocket:** set the four `SHIPROCKET_*` values. Book a courier from an order in the admin panel; tracking then appears on the customer's order page. Webhook: `https://<domain>/api/webhooks/courier`.

## Admin panel

Open http://localhost:5174 and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `backend/.env`. If no super admin exists when the API starts, it creates one from those values. Change the password from **Account** after you first sign in.

- **Dashboard:** revenue, orders at each stage, recent orders, low stock.
- **Orders:** search and filter, then move each order placed → confirmed → shipped → delivered. Book the courier, open the label and refund cancelled prepaid orders from the order page. Cancelling puts the items back in stock.
- **Reviews, Returns, Stock alerts:** approve reviews, handle return requests, see who is waiting for a size.
- **Products:** create, edit, hide or delete products; upload and reorder images; edit highlights and info sections; set price, stock and category. A new category appears in the store on its own.
- **Team** (super admin only): add admins, change roles, disable or remove accounts.

Roles: a **superadmin** can do everything. An **admin** manages products and orders but not the team.

## API

| Method | Path | |
|---|---|---|
| GET | `/api/products?category=&featured=` | list active products |
| GET | `/api/products/categories` | distinct categories |
| GET | `/api/products/:slug` | single product |
| POST | `/api/orders` | place an order (`paymentMethod`: `prepaid` or `cod`); prices and stock are checked on the server |
| GET | `/api/orders/:orderNumber` | order status and tracking |
| POST | `/api/orders/:orderNumber/payment` | confirm a Razorpay payment |
| GET | `/api/shop` | payment options and COD charge |
| POST | `/api/webhooks/{payments,courier}` | Razorpay and Shiprocket updates |
| POST | `/api/admin/auth/login` | admin sign-in, returns a JWT |
| * | `/api/admin/{stats,products,orders}` | admin only (Bearer token) |
| * | `/api/admin/admins` | super admin only |

## Production

The Dockerfile runs PostgreSQL, the API, the storefront and the admin panel (`/admin`) in **one** container, with data on one volume at `/data`.

```bash
fly launch --no-deploy --copy-config   # first time only
fly secrets set JWT_SECRET=... ADMIN_EMAIL=... ADMIN_PASSWORD=...   # plus the Razorpay and Shiprocket values
fly deploy --ha=false                  # --ha=false keeps it to one machine
```

Never scale above one machine: the database lives on its volume. Take regular backups of `/data`.
