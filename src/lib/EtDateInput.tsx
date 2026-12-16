/* Date picker in the Ethiopian calendar: day, month and year boxes. Stores and returns Gregorian 'YYYY-MM-DD'. */
import { ET_MONTHS, daysInEthMonth, etToday, isoOfEth, toEthDay, gregTip } from './ethiopian';

export function EtDateInput({ value, onChange, disabled, clearable = true }: { value: string | null | undefined; onChange: (iso: string | null) => void; disabled?: boolean; clearable?: boolean }) {
  const cur = value && /^\d{4}-\d{2}-\d{2}/.test(value) ? toEthDay(new Date(value.slice(0, 10) + 'T00:00:00Z')) : null;
  const t = etToday(); const years = [t.y - 1, t.y, t.y + 1, t.y + 2];
  if (cur && !years.includes(cur.y)) years.unshift(cur.y);
  const put = (y: number, m: number, d: number) => onChange(isoOfEth(y, m, Math.min(d, daysInEthMonth(y, m))));
  const y = cur?.y ?? t.y, m = cur?.m ?? t.m, d = cur?.d ?? t.d;
  return <span className="row etdate" style={{ gap: 4, flexWrap: 'nowrap' }} title={gregTip(value)}>
    <select aria-label="Month" disabled={disabled} value={cur ? m : ''} onChange={e => put(y, Number(e.target.value), d)}>
      {!cur && <option value="">Month</option>}{ET_MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
    <select aria-label="Day" disabled={disabled} value={cur ? d : ''} onChange={e => put(y, m, Number(e.target.value))}>
      {!cur && <option value="">Day</option>}{Array.from({ length: daysInEthMonth(y, m) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
    <select aria-label="Year (E.C.)" disabled={disabled} value={cur ? y : ''} onChange={e => put(Number(e.target.value), m, d)}>
      {!cur && <option value="">Year</option>}{years.map(v => <option key={v} value={v}>{v}</option>)}</select>
    {clearable && cur && !disabled && <button type="button" className="btn sm" title="Clear the date" onClick={() => onChange(null)}>×</button>}
  </span>;
}

/** A date shown the Ethiopian way, with the Gregorian date on hover. */
export { etDate } from './ethiopian';
