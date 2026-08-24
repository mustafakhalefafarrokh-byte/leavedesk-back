import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorHandler } from './middleware/errorHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { authRouter } from './modules/auth/auth.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { leaveRequestsRouter } from './modules/leaveRequests/leaveRequests.routes.js';
import { leaveTypesRouter } from './modules/leaveTypes/leaveTypes.routes.js';
import {
  hourlyLeaveRouter,
  leavePolicyRouter,
} from './modules/hourlyLeave/hourlyLeave.routes.js';
import { balancesRouter, branchHeadsRouter, employeesRouter } from './modules/users/users.routes.js';

export function createApp() {
  const app = express();
  const clientOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';

  // Required behind Render/Vercel proxies so secure cookies work
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
    }),
  );
  app.use(express.json());
  app.use(cookieParser());
  app.use('/brand', express.static(path.join(__dirname, '../public/brand')));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'leave-management-api' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/leave-types', leaveTypesRouter);
  app.use('/api/employees', employeesRouter);
  app.use('/api/branch-heads', branchHeadsRouter);
  app.use('/api/balances', balancesRouter);
  app.use('/api/leave-requests', leaveRequestsRouter);
  app.use('/api/hourly-leave', hourlyLeaveRouter);
  app.use('/api/leave-policy', leavePolicyRouter);

  app.use(errorHandler);
  return app;
}
