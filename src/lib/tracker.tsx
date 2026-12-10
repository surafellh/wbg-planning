import type { Row } from './data';

/** Weekly-tracker tasks confirmed as delivering an ERP activity. Evidence only: nothing here enters a score. */
export function linkedTasks(db: { tracker_task_links?: Row[] }, activityId: string): Row[] {
  return (db.tracker_task_links || []).filter(t => t.state === 'confirmed' && t.activity_line_id === activityId)
    .sort((a, b) => String(b.last_week || '').localeCompare(String(a.last_week || '')));
}

/** Small count shown beside an activity's name. */
export function TaskCount({ n }: { n: number }) { return n ? <span className="mini"> · {n} weekly task{n > 1 ? 's' : ''}</span> : null; }

/** The weekly tasks behind an ERP activity, as supporting evidence. */
export function LinkedTasksList({ tasks }: { tasks: Row[] }) {
  if (!tasks.length) return null;
  const done = tasks.filter(t => t.status === 'Done').length;
  return <div style={{ marginTop: 10 }}>
    <div className="mini"><b>Weekly work behind this activity</b> · {tasks.length} task{tasks.length > 1 ? 's' : ''}, {done} done · from the weekly tracker, shown as evidence (it does not change the achievement above)</div>
    <div className="tw"><table className="t"><thead><tr><th>Weekly task</th><th>Owner</th><th>Status</th><th className="n">Done</th><th>Last week</th></tr></thead>
      <tbody>{tasks.map(t => <tr key={t.id}><td className="ind">{t.title}<div className="mini">{t.tracker_ref}</div></td><td className="mini">{t.owner_name || '—'}</td><td className="mini">{t.status || '—'}</td>
        <td className="n">{t.pct != null ? `${Math.round(Number(t.pct))}%` : '—'}</td><td className="mini">{t.last_week ? String(t.last_week).slice(0, 10) : '—'}</td></tr>)}</tbody></table></div></div>;
}
