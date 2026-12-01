import type { DB } from '../db/database.ts';
import { all, one, run } from '../db/database.ts';
import { HttpError, notFound } from '../http.ts';
import type { Category, CategoryType } from '../../../shared/types.ts';
import type { categoryInput } from '../../../shared/schemas.ts';
import type { z } from 'zod';

type CategoryData = z.output<typeof categoryInput>;

interface CategoryRow {
  id: number;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
  tx_count: number;
}

const SELECT_CATEGORIES = `
  SELECT c.*, (SELECT COUNT(*) FROM transactions t WHERE t.category_id = c.id) AS tx_count
  FROM categories c`;

function toCategory(r: CategoryRow): Category {
  return { id: r.id, name: r.name, type: r.type, color: r.color, icon: r.icon, transactionCount: r.tx_count };
}

export async function listCategories(db: DB): Promise<Category[]> {
  return (await all<CategoryRow>(db, `${SELECT_CATEGORIES} ORDER BY c.type DESC, c.name COLLATE NOCASE`)).map(toCategory);
}

export async function getCategory(db: DB, id: number): Promise<Category> {
  const row = await one<CategoryRow>(db, `${SELECT_CATEGORIES} WHERE c.id = ?`, id);
  if (!row) throw notFound('Kategori');
  return toCategory(row);
}

/** Pastikan kategori ada dan jenisnya cocok dengan jenis transaksi. */
export async function assertCategoryFor(db: DB, categoryId: number, type: CategoryType): Promise<void> {
  const row = await one<{ type: CategoryType }>(db, 'SELECT type FROM categories WHERE id = ?', categoryId);
  if (!row) throw new HttpError(400, 'Kategori tidak ditemukan');
  if (row.type !== type) {
    throw new HttpError(400, `Kategori ini untuk ${row.type === 'income' ? 'pemasukan' : 'pengeluaran'}`);
  }
}

async function assertUnique(db: DB, data: CategoryData, exceptId?: number): Promise<void> {
  const dup = await one(
    db,
    'SELECT 1 FROM categories WHERE name = ? COLLATE NOCASE AND type = ? AND id != ?',
    data.name,
    data.type,
    exceptId ?? 0,
  );
  if (dup) throw new HttpError(409, `Kategori "${data.name}" sudah ada`);
}

export async function createCategory(db: DB, data: CategoryData): Promise<Category> {
  await assertUnique(db, data);
  const res = await run(
    db,
    'INSERT INTO categories (name, type, color, icon) VALUES (?, ?, ?, ?)',
    data.name,
    data.type,
    data.color,
    data.icon,
  );
  return getCategory(db, res.lastInsertRowid);
}

export async function updateCategory(db: DB, id: number, data: CategoryData): Promise<Category> {
  const current = await getCategory(db, id);
  await assertUnique(db, data, id);
  if (current.type !== data.type && current.transactionCount > 0) {
    throw new HttpError(409, 'Jenis kategori tidak bisa diubah karena sudah dipakai transaksi');
  }
  await run(db, 'UPDATE categories SET name = ?, type = ?, color = ?, icon = ? WHERE id = ?', data.name, data.type, data.color, data.icon, id);
  return getCategory(db, id);
}

/** Hapus kategori. Transaksi & langganan terkait menjadi "tanpa kategori". */
export async function deleteCategory(db: DB, id: number): Promise<void> {
  const [, , del] = await db.batch([
    { sql: 'UPDATE transactions SET category_id = NULL WHERE category_id = ?', args: [id] },
    { sql: 'UPDATE subscriptions SET category_id = NULL WHERE category_id = ?', args: [id] },
    { sql: 'DELETE FROM categories WHERE id = ?', args: [id] },
  ]);
  if (del.rowsAffected === 0) throw notFound('Kategori');
}
