import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
  try {
    const { username, pin } = await req.json();
    if (typeof username !== "string" || username.trim().length < 3 || username.length > 64 ||
        typeof pin !== "string" || !/^\d{4}$/.test(pin)) {
      return Response.json({ error: "Username atau PIN tidak valid." }, { status: 400, headers: cors });
    }
    const url = Deno.env.get("SUPABASE_URL")!;
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.rpc("check_pin_login", { p_username: username.trim(), p_pin: pin });
    if (error) throw error;
    const result = data?.[0];
    if (!result || !result.pin_ok) {
      return Response.json({ error: result?.locked ? "Terlalu banyak percobaan. Coba lagi 15 menit." : "Username atau PIN salah." }, { status: 401, headers: cors });
    }
    // A one-time magic-link token creates a normal Supabase Auth session; the PIN itself is never an Auth password.
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: result.email });
    if (linkError) throw linkError;
    return Response.json({ token_hash: link.properties.hashed_token, type: "magiclink" }, { headers: cors });
  } catch (_error) {
    return Response.json({ error: "Login sementara gagal. Coba lagi." }, { status: 500, headers: cors });
  }
});
