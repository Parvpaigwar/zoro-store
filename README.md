# ZORO STORE

Online store for fitted men's essentials: React storefront, Express + MongoDB API, and an admin panel. Product details and pricing are in [docs/PRODUCT.md](docs/PRODUCT.md).

```
zoro-store/
├── backend/            Express + Mongoose API
│   ├── public/images/  product images (served at /images)
│   └── src/
│       ├── data/       products.js (catalogue seed), collections.js
│       ├── lib/        pricing, razorpay, shiprocket, orders
│       ├── models/
│       └── routes/     store routes, webhooks, admin/
├── frontend/           React + Vite storefront
│   ├── public/         media/ and videos/
│   └── src/config/     site.js (menus, contact details), policies.js
├── admin/              React + Vite admin panel
├── deploy/, Dockerfile, fly.toml   everything in one container
└── docs/PRODUCT.md
```

## Run it

```bash
npm install
nvm use            # Node 20 (see .nvmrc)
npm run dev        # API :5000 · storefront http://localhost:5173 · admin http://localhost:5174
```

Copy `backend/.env.example` to `backend/.env` first and set `JWT_SECRET`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

With no `MONGO_URI` in `backend/.env`, the API starts an **in-memory MongoDB** and seeds it automatically. That is handy for development, but orders are lost on restart.

For persistent data, put a real MongoDB/Atlas URI in `backend/.env` and seed it:

```bash
MONGO_URI=mongodb+srv://...   # in backend/.env
npm run seed                   # upserts products by slug; never touches orders
```

## Adding a product

Use **Products > New** in the admin panel. To add it to the starting catalogue instead, put images in `backend/public/images/products/` and an entry in `backend/src/data/products.js`, then run `npm run seed`. Seeding adds new products and never overwrites existing ones unless you run `npm run seed -- --force`.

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

The Dockerfile runs MongoDB, the API, the storefront and the admin panel (`/admin`) in **one** container, with data on one volume at `/data`.

```bash
fly launch --no-deploy --copy-config   # first time only
fly secrets set JWT_SECRET=... ADMIN_EMAIL=... ADMIN_PASSWORD=...   # plus the Razorpay and Shiprocket values
fly deploy --ha=false                  # --ha=false keeps it to one machine
```

Never scale above one machine: the database lives on its volume. Take regular backups of `/data`.
