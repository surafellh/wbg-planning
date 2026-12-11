import { useData, byId } from '../../lib/data';
import { Page, Empty } from '../../lib/ui';
import { ErpRefresh } from '../Settings';

/** One page for a unit head: upload the ERP export, press one button, and only this unit's OKRs and activity plan are loaded. */
export function LoadMyUnit() {
  const { db, unit, can } = useData();
  if (!db) return null;
  const u = unit && byId(db.org_units, unit);
  if (!u) return <Page title="Load my unit"><Empty>Pick your unit at the top first.</Empty></Page>;
  if (!can('editPlan')) return <Page title="Load my unit"><Empty>Only unit heads, planning heads and Group admins can load a unit.</Empty></Page>;
  return <Page title={`Load ${u.name}`} desc="Take the OKRs and the activity plan from your ERP export into the app in one step.">
    <ErpRefresh unitScope={u.id} />
  </Page>;
}
