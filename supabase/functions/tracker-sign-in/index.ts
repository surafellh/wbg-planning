// One login: a person signed in to the weekly tracker gets into Planning without a second password.
// The browser sends its tracker access token. The tracker itself says whose it is, whether the email is confirmed and whether the
// account is active; only then a Planning session is made for exactly that email.
// Settings live in the table app_private, key "tracker": {"url": tracker project address, "key": its publishable key}. Nothing secret is returned.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-space", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: cfg } = await admin.from("app_private").select("value").eq("key", "tracker").maybeSingle();
    if (!cfg?.value) return json({ error: "not_set_up" }, 503);
    const tracker = JSON.parse(cfg.value) as { url: string; key: string };
    const { token } = await req.json().catch(() => ({ token: null }));
    if (!token) return json({ url: tracker.url, key: tracker.key }); // the browser needs these to read and renew its own tracker session

    const head = { apikey: tracker.key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const u = await fetch(`${tracker.url}/auth/v1/user`, { headers: head });
    if (u.status === 401 || u.status === 403) return json({ error: "expired" }, 401);
    if (!u.ok) return json({ error: "tracker_down" }, 502);
    const who = await u.json(); const email = String(who.email || "").trim().toLowerCase();
    if (!email || !(who.email_confirmed_at || who.confirmed_at)) return json({ error: "not_confirmed" }, 403);
    const m = await fetch(`${tracker.url}/rest/v1/rpc/wbg_me`, { method: "POST", headers: head, body: "{}" });
    if (!m.ok) return json({ error: "tracker_down" }, 502);
    const me = await m.json();
    if (me?.status !== "active") return json({ error: "not_active" }, 403);
    if (!me.setupDone) return json({ error: "not_ready" }, 403);
    if (String(me.email || "").trim().toLowerCase() !== email) return json({ error: "not_active" }, 403);

    // find the Planning account for this email, or make it
    let user: any = null; const { data: prof } = await admin.from("profiles").select("id").ilike("email", email.replace(/[\\%_]/g, "\\$&")).limit(1).maybeSingle();
    if (prof?.id) { const { data } = await admin.auth.admin.getUserById(prof.id); if ((data?.user?.email || "").toLowerCase() === email) user = data!.user; }
    for (let page = 1; page < 50 && !user; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 }); if (error) throw error;
      user = data.users.find((x) => (x.email || "").toLowerCase() === email) || null; if (data.users.length < 200) break;
    }
    const app = { tracker: email, place: { unit: me.unit || null, departments: Array.isArray(me.departments) ? me.departments : [], title: me.jobTitle || me.title || null } };
    if (!user) {
      const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, app_metadata: app, user_metadata: { full_name: me.name || email } });
      if (error) throw error; user = data.user;
      await admin.from("profiles").upsert({ id: user.id, email, full_name: me.name || null }, { onConflict: "id", ignoreDuplicates: true });
    } else {
      // the first time through the tracker, any earlier Planning password stops working
      const first = user.app_metadata?.tracker !== email;
      const { error } = await admin.auth.admin.updateUserById(user.id, { app_metadata: { ...(user.app_metadata || {}), ...app }, user_metadata: { ...(user.user_metadata || {}), full_name: user.user_metadata?.full_name || me.name, must_change_password: false }, ...(first ? { password: crypto.randomUUID() + crypto.randomUUID().slice(0, 30), email_confirm: true } : {}) });
      if (error) throw error;
    }
    const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (error) throw error;
    return json({ token_hash: link.properties.hashed_token });
  } catch (e) {
    console.error(e); return json({ error: "failed" }, 500);
  }
});
