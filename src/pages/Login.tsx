/* Planning has no sign-in of its own: the weekly tracker's login opens it. */
import { toTracker, type Door } from '../lib/tracker';

const SAY: Record<Exclude<Door, 'open'>, [string, string, string]> = {
  signin: ['Sign in to the weekly tracker', 'Planning is part of the weekly tracker. Sign in there once and Planning opens with the same login. You do not need a separate password.', 'Go to sign in'],
  not_ready: ['Finish your tracker profile first', 'Your weekly tracker account still needs your unit and role. Complete it there, then come back to Planning.', 'Open the weekly tracker'],
  not_active: ['Your weekly tracker account is not active', 'Planning opens only for active tracker accounts. Ask Group Strategy to switch your account on.', 'Open the weekly tracker'],
  not_confirmed: ['Confirm your email first', 'Sign in to the weekly tracker with the code sent to your email, then come back to Planning.', 'Open the weekly tracker'],
  offline: ['Planning could not check your login', 'The connection or the tracker did not answer. Try again in a moment.', ''],
};
export default function DoorScreen({ door }: { door: Exclude<Door, 'open'> }) {
  const [t, say, go] = SAY[door];
  return <div className="login"><div className="card stack" style={{ width: 'min(460px,100%)' }}><div className="brand" style={{ padding: 0 }}><span>WBG</span>Planning &amp; Performance</div><h2>{t}</h2><p>{say}</p>
    <div className="row">{go ? <button className="btn pri" onClick={toTracker}>{go}</button> : <button className="btn pri" onClick={() => location.reload()}>Try again</button>}</div></div></div>;
}
