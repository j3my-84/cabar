/** Rute dompet, kategori, dan transaksi. */
import { Router } from 'express';
import type { DB } from '../db/database.ts';
import { HttpError, optionalInt, optionalString, parseId, validate } from '../http.ts';
import { createAccount, deleteAccount, listAccounts, updateAccount } from '../services/accounts.ts';
import { createCategory, deleteCategory, listCategories, updateCategory } from '../services/categories.ts';
import {
  createTransaction,
  deleteTransaction,
  getTransaction,
  listTransactions,
  transactionsCsv,
  updateTransaction,
} from '../services/transactions.ts';
import type { TransactionFilter } from '../services/transactions.ts';
import { accountInput, categoryInput, transactionInput } from '../../../shared/schemas.ts';
import { isIsoDate } from '../../../shared/dates.ts';
import type { TransactionType } from '../../../shared/types.ts';

const TX_TYPES: TransactionType[] = ['income', 'expense', 'transfer'];

function parseTxFilter(query: Record<string, unknown>): TransactionFilter {
  const from = optionalString(query.from);
  const to = optionalString(query.to);
  const type = optionalString(query.type);
  if (from && !isIsoDate(from)) throw new HttpError(400, 'Parameter "from" harus YYYY-MM-DD');
  if (to && !isIsoDate(to)) throw new HttpError(400, 'Parameter "to" harus YYYY-MM-DD');
  if (type && !TX_TYPES.includes(type as TransactionType)) throw new HttpError(400, 'Jenis transaksi tidak valid');
  return {
    from,
    to,
    type: type as TransactionType | undefined,
    accountId: optionalInt(query.accountId),
    categoryId: optionalInt(query.categoryId),
    subscriptionId: optionalInt(query.subscriptionId),
    q: optionalString(query.q)?.slice(0, 100),
    limit: optionalInt(query.limit),
    offset: optionalInt(query.offset),
  };
}

export function financeRoutes(db: DB): Router {
  const r = Router();

  // ── Dompet ───────────────────────────────────────────
  r.get('/accounts', async (_req, res) => {
    res.json(await listAccounts(db));
  });
  r.post('/accounts', async (req, res) => {
    res.status(201).json(await createAccount(db, validate(accountInput, req.body)));
  });
  r.put('/accounts/:id', async (req, res) => {
    res.json(await updateAccount(db, parseId(req.params.id), validate(accountInput, req.body)));
  });
  r.delete('/accounts/:id', async (req, res) => {
    await deleteAccount(db, parseId(req.params.id));
    res.status(204).end();
  });

  // ── Kategori ─────────────────────────────────────────
  r.get('/categories', async (_req, res) => {
    res.json(await listCategories(db));
  });
  r.post('/categories', async (req, res) => {
    res.status(201).json(await createCategory(db, validate(categoryInput, req.body)));
  });
  r.put('/categories/:id', async (req, res) => {
    res.json(await updateCategory(db, parseId(req.params.id), validate(categoryInput, req.body)));
  });
  r.delete('/categories/:id', async (req, res) => {
    await deleteCategory(db, parseId(req.params.id));
    res.status(204).end();
  });

  // ── Transaksi ────────────────────────────────────────
  r.get('/transactions', async (req, res) => {
    res.json(await listTransactions(db, parseTxFilter(req.query)));
  });
  r.get('/transactions/export.csv', async (req, res) => {
    const filter = parseTxFilter(req.query);
    const name = `cabar-transaksi${filter.from ? `-${filter.from}` : ''}${filter.to ? `_${filter.to}` : ''}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.send(await transactionsCsv(db, filter));
  });
  r.get('/transactions/:id', async (req, res) => {
    res.json(await getTransaction(db, parseId(req.params.id)));
  });
  r.post('/transactions', async (req, res) => {
    res.status(201).json(await createTransaction(db, validate(transactionInput, req.body)));
  });
  r.put('/transactions/:id', async (req, res) => {
    res.json(await updateTransaction(db, parseId(req.params.id), validate(transactionInput, req.body)));
  });
  r.delete('/transactions/:id', async (req, res) => {
    await deleteTransaction(db, parseId(req.params.id));
    res.status(204).end();
  });

  return r;
}
