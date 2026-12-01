import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './db/database.ts';
import type { AppConfig } from './config.ts';
import type { ReminderRunner } from './reminders/scheduler.ts';
import { errorHandler } from './http.ts';
import { authRoutes, requireSession } from './auth.ts';
import { financeRoutes } from './routes/finance.ts';
import { subscriptionRoutes } from './routes/subscriptions.ts';
import { systemRoutes } from './routes/system.ts';

export interface AppDeps {
  db: DB;
  config: AppConfig;
  runner: ReminderRunner;
  /** Folder hasil build React. Null di Vercel (file statis dilayani CDN). */
  clientDist?: string | null;
}

export function createApp({ db, config, runner, clientDist = null }: AppDeps): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  if (config.isVercel) app.set('trust proxy', true);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '10mb' }));
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(authRoutes(config));
  api.use(requireSession(config));
  api.use(financeRoutes(db));
  api.use(subscriptionRoutes(db));
  api.use(systemRoutes(db, runner, config));
  api.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint tidak ditemukan' });
  });
  app.use('/api', api);

  // Mode produksi lokal: sajikan hasil build React (npm run build) + fallback SPA.
  if (clientDist && fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
