// Retired: Planning has no passwords of its own any more. People sign in to the weekly tracker (see tracker-sign-in).
Deno.serve(() => new Response(JSON.stringify({ error: "Planning opens with the weekly tracker login. There are no separate passwords." }), { status: 410, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" } }));
