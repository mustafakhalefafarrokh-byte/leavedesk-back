# Backend

Express API and database for LeaveDesk.

## Stack

- Node.js + Express + TypeScript
- Prisma ORM
- PostgreSQL (Neon free tier)
- JWT auth (HTTP-only cookies)
- Zod validation

## Setup

1. Create a free Neon DB and copy the connection string.  
2. Put it in `.env` as `DATABASE_URL`.

From repo root:

```bash
npm install --prefix backend
cd backend
npx prisma migrate deploy
npm run db:seed
npm run dev
```

API runs at **http://localhost:4000**

## Environment

Copy `.env.example` to `.env`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST/neondb?sslmode=require"
JWT_SECRET="change-me"
CLIENT_ORIGIN="http://localhost:5173"
PORT=4000
NODE_ENV=development
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start API with hot reload |
| `npm run build` | Compile TypeScript |
| `npm start` | Run compiled `dist/` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Seed admin + demo employee |
| `npm test` | Leave-day unit tests |

## Seed accounts

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@company.com` | `Admin123!` |
| Employee | `employee@company.com` | `Employee123!` |

## Structure

```text
prisma/            # Schema, migrations, seed
src/
├── middleware/    # Auth + errors
├── modules/       # auth, users, leaveTypes, leaveRequests, dashboard
├── utils/         # JWT, passwords, leave days
└── lib/           # Prisma client
```

## Database

PostgreSQL via Prisma. Free host guide: [../docs/DEPLOY.md](../docs/DEPLOY.md)

## Related

- Frontend: [../frontend/README.md](../frontend/README.md)
- Docs: [../docs/README.md](../docs/README.md)
