import { peso } from './money';
import type { Report } from './types';

export function BalanceDetails({ report }: { report: Report }) {
  return <><div className="report-summary balance-details" aria-label="Monthly balance calculation">{[
    ['Opening balance / carried over', report.opening_balance],
    ['Income received this month', report.income],
    ['Total available balance', report.available_balance],
    ['Expenses this month', report.expense],
    ['Remaining balance', report.closing_balance],
  ].map(([label, value]) => <div className="panel" key={label}><span>{label}</span><strong>{peso(value)}</strong></div>)}</div><p className="daily-report-caption">Carryover is automatic. If you previously entered leftover money again as income, review those entries to avoid counting it twice.</p></>;
}

export function CarryoverNotice({ report }: { report: Pick<Report, 'carryover_review'> }) {
  const review = report.carryover_review;
  if (!review.count) return null;
  return <section className="panel carryover-notice" role="status"><h2>Review possible manual carryovers</h2><p>{review.count} income {review.count === 1 ? 'entry mentions' : 'entries mention'} a carried or remaining balance ({peso(review.amount)}). These entries are still included as recorded. Automatic carryover may duplicate money if an entry was only a transfer from a previous month. Review each entry in Transactions; nothing has been changed automatically.</p><ul>{review.items.map(item => <li key={item.id}>{item.transaction_date} · {item.description} · {peso(item.amount)}</li>)}</ul>{review.count > review.items.length && <p>Showing the first {review.items.length} matches. Review all similar income entries in Transactions.</p>}<p>Descriptions cannot identify every manual carryover. Check any old entries you used to bring money forward.</p></section>;
}
