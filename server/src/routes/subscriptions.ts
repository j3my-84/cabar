/** Rute langganan aplikasi & tagihan rutin. */
import { Router } from 'express';
import type { DB } from '../db/database.ts';
import { HttpError, optionalString, parseId, validate } from '../http.ts';
import { makeCtx } from '../services/settings.ts';
import {
  createSubscription,
  deleteSubscription,
  getSubscription,
  listSubscriptions,
  paySubscription,
  setSubscriptionStatus,
  updateSubscription,
} from '../services/subscriptions.ts';
import { listTransactions } from '../services/transactions.ts';
import { payInput, statusInput, subscriptionInput } from '../../../shared/schemas.ts';
import type { SubscriptionKind, SubscriptionStatus } from '../../../shared/types.ts';

export function subscriptionRoutes(db: DB): Router {
  const r = Router();

  r.get('/subscriptions', async (req, res) => {
    const kind = optionalString(req.query.kind);
    const status = optionalString(req.query.status);
    if (kind && !['subscription', 'bill'].includes(kind)) throw new HttpError(400, 'Parameter "kind" tidak valid');
    if (status && !['active', 'paused', 'cancelled'].includes(status)) {
      throw new HttpError(400, 'Parameter "status" tidak valid');
    }
    res.json(
      await listSubscriptions(db, await makeCtx(db), {
        kind: kind as SubscriptionKind | undefined,
        status: status as SubscriptionStatus | undefined,
      }),
    );
  });

  r.get('/subscriptions/:id', async (req, res) => {
    res.json(await getSubscription(db, parseId(req.params.id), await makeCtx(db)));
  });

  r.get('/subscriptions/:id/payments', async (req, res) => {
    const id = parseId(req.params.id);
    await getSubscription(db, id, await makeCtx(db)); // 404 bila tidak ada
    res.json(await listTransactions(db, { subscriptionId: id, limit: 500 }));
  });

  r.post('/subscriptions', async (req, res) => {
    res.status(201).json(await createSubscription(db, validate(subscriptionInput, req.body), await makeCtx(db)));
  });

  r.put('/subscriptions/:id', async (req, res) => {
    res.json(await updateSubscription(db, parseId(req.params.id), validate(subscriptionInput, req.body), await makeCtx(db)));
  });

  r.post('/subscriptions/:id/pay', async (req, res) => {
    res.json(await paySubscription(db, parseId(req.params.id), validate(payInput, req.body ?? {}), await makeCtx(db)));
  });

  r.post('/subscriptions/:id/status', async (req, res) => {
    const { status } = validate(statusInput, req.body);
    res.json(await setSubscriptionStatus(db, parseId(req.params.id), status, await makeCtx(db)));
  });

  r.delete('/subscriptions/:id', async (req, res) => {
    await deleteSubscription(db, parseId(req.params.id));
    res.status(204).end();
  });

  return r;
}
