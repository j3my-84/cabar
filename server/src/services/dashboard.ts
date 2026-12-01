import type { DB } from '../db/database.ts';
import { all, one } from '../db/database.ts';
import type { Ctx } from './settings.ts';
import { listAccounts } from './accounts.ts';
import { listSubscriptions } from './subscriptions.ts';
import { listTransactions } from './transactions.ts';
import { monthRange, shiftMonth } from '../../../shared/dates.ts';
import type { DashboardData } from '../../../shared/types.ts';

const TREND_MONTHS = 6;
const UPCOMING_DAYS = 30;

export async function getDashboard(db: DB, ctx: Ctx, month = ctx.today.slice(0, 7)): Promise<DashboardData> {
  const { from, to } = monthRange(month);

  const totalBalance = (await listAccounts(db))
    .filter((a) => !a.archived)
    .reduce((sum, a) => sum + a.balance, 0);

  const totals = await one<{ income: number | null; expense: number | null }>(
    db,
    `SELECT SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS income,
            SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS expense
     FROM transactions WHERE date BETWEEN ? AND ?`,
    from,
    to,
  );
  const income = totals?.income ?? 0;
  const expense = totals?.expense ?? 0;

  const categoryBreakdown = (await all<{ category_id: number | null; name: string | null; color: string | null; total: number }>(
    db,
    `SELECT t.category_id, c.name, c.color, SUM(t.amount) AS total
     FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.type = 'expense' AND t.date BETWEEN ? AND ?
     GROUP BY t.category_id ORDER BY total DESC`,
    from,
    to,
  )).map((r) => ({
    categoryId: r.category_id,
    name: r.name ?? 'Tanpa kategori',
    color: r.color ?? '#94a3b8',
    total: r.total,
  }));

  const trendStart = monthRange(shiftMonth(month, -(TREND_MONTHS - 1))).from;
  const trendRows = await all<{ month: string; income: number; expense: number }>(
    db,
    `SELECT substr(date, 1, 7) AS month,
            SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS income,
            SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS expense
     FROM transactions WHERE date BETWEEN ? AND ?
     GROUP BY month`,
    trendStart,
    to,
  );
  const byMonth = new Map(trendRows.map((r) => [r.month, r]));
  const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
    const m = shiftMonth(month, i - (TREND_MONTHS - 1));
    const row = byMonth.get(m);
    return { month: m, income: row?.income ?? 0, expense: row?.expense ?? 0 };
  });

  const active = await listSubscriptions(db, ctx, { status: 'active' });
  const monthlyTotal = active.reduce((sum, s) => sum + s.monthlyCost, 0);

  return {
    today: ctx.today,
    month,
    baseCurrency: ctx.settings.baseCurrency,
    totalBalance,
    income,
    expense,
    net: income - expense,
    subscriptions: {
      activeCount: active.length,
      monthlyTotal,
      yearlyTotal: monthlyTotal * 12,
      dueIn7Days: active.filter((s) => s.daysLeft >= 0 && s.daysLeft <= 7).length,
    },
    upcoming: active.filter((s) => s.daysLeft >= 0 && s.daysLeft <= UPCOMING_DAYS),
    overdue: active.filter((s) => s.daysLeft < 0),
    categoryBreakdown,
    trend,
    recentTransactions: (await listTransactions(db, { limit: 6 })).items,
  };
}
