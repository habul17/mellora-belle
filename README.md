# Mellora Belle

The online store for Mellora Belle, a clothing brand. Live at **[mellorabelle.com](https://mellorabelle.com)**.

Customers browse, pay online and track their parcel. The owner runs products, stock, orders, returns and refunds from an admin panel. Parcels are booked with the courier automatically.

## Tech stack

| Part | Built with |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, React Router. Hosted on Vercel |
| Backend | Node.js, Express 5, TypeScript. Hosted on Render |
| Database | PostgreSQL on Neon, with Prisma ORM and migrations |
| Payments | Razorpay |
| Shipping | Shiprocket |
| Email | Resend |
| Error alerts | Sentry |

## Features

**For customers**

- Products with sizes (S to XXL), stock per size and sale prices
- Cart, checkout and online payment
- Sign in with a one-time code sent by email
- Order history with courier tracking
- Cancel an order or ask for a return from the order page

**For the owner (admin panel)**

- Add and edit products, categories, sizes and stock
- Move orders through Paid, Packed, Shipped and Delivered
- Approve or decline cancellations and returns, send replacements, issue refunds
- Admin login needs a password and a 2-factor code from an authenticator app
- Every admin action is saved in an audit log

## How the tricky parts work

- **Stock is held during payment.** Checkout holds the stock for 15 minutes. If the payment never finishes, a background job cancels the order and puts the stock back. This runs in a database transaction, so stock is never added back twice.
- **No paid order is lost.** Before cancelling an unpaid order, the server asks Razorpay whether it was actually paid. A Razorpay webhook also confirms payments, so closing the browser tab mid-payment is safe.
- **Payments are verified on the server.** Signatures are checked with HMAC-SHA256 and a constant-time compare.
- **Order emails are never dropped.** Each email is saved to the database first, then sent. Failed sends are retried.
- **Courier booking can resume.** Booking a parcel takes 4 Shiprocket calls. Each result is saved as it arrives, so a retry continues from where it stopped and nothing is booked twice. Retries wait 2, 4, 8, 16, then 32 minutes.
- **Secure login.** Short-lived JWT access tokens (15 minutes). The refresh token lives in an httpOnly cookie and rotates on every use. Login routes are rate limited, inputs are validated with Zod, and Helmet sets security headers.

## Project structure

```
backend/
  src/index.ts        API routes (46 endpoints)
  src/lib/            payments, shipping, emails, auth, stock
  src/middleware/     requireAuth, requireAdmin
  prisma/             database schema and migrations
frontend/
  src/pages/          shop, cart, checkout, orders, admin, policy pages
  src/components/     shared UI
  src/lib/            API calls and helpers
```

## Run it locally

You need Node.js and a PostgreSQL database.

```bash
# Backend: runs on http://localhost:4000
cd backend
npm install
npx prisma migrate dev
npm run dev

# Frontend: runs on http://localhost:5173
cd frontend
npm install
npm run dev
```

**backend/.env**

- Required: `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_URL`
- Optional, each turns on one feature: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_WEBHOOK_TOKEN`, `CLOUDINARY_URL` (photo upload on the Products page)

**frontend/.env**

- `VITE_API_URL`: the backend address, e.g. `http://localhost:4000`
