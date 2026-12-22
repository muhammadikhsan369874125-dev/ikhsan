import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method tidak diizinkan." }, 405);
  }

  try {
    const url = Deno.env.get("SUPABASE_URL");

    // Supabase menyediakan API keys baru sebagai JSON map.
    // Ambil key "default" dan tetap dukung nama environment legacy.
    function readDefaultKey(envName: string): string | null {
      const raw = Deno.env.get(envName);
      if (!raw) return null;

      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" &&
            typeof parsed.default === "string" && parsed.default.length > 0) {
          return parsed.default;
        }
      } catch {
        // Bukan JSON map; lanjutkan fallback untuk secret legacy.
      }
      return null;
    }

    const anonKey =
      readDefaultKey("SUPABASE_PUBLISHABLE_KEYS") ??
      Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey =
      readDefaultKey("SUPABASE_SECRET_KEYS") ??
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!url || !anonKey || !serviceKey) {
      console.error("Supabase function credentials are missing", {
        hasUrl: !!url,
        hasPublishableKey: !!anonKey,
        hasSecretKey: !!serviceKey,
      });
      throw new Error("Konfigurasi Supabase tidak lengkap. Pastikan default API keys tersedia pada Edge Function.");
    }

    const authHeader = req.headers.get("Authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({
        success: false,
        error: "Token sesi tidak ditemukan.",
      }, 401);
    }

    const authClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const token = authHeader.slice(7);

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(token);

    if (authError || !user) {
      return jsonResponse({
        success: false,
        error: "Sesi tidak valid.",
      }, 401);
    }

    const adminClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // Periksa profil berdasarkan ID dari token yang sudah diverifikasi.
    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id, username, role, approval_status")
      .eq("id", user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      profile.role !== "admin" ||
      profile.approval_status !== "approved"
    ) {
      console.error("ADMIN AUTHORIZATION FAILED", {
        auth_user_id: user.id,
        profile_found: !!profile,
        profile_id: profile?.id ?? null,
        profile_username: profile?.username ?? null,
        profile_role: profile?.role ?? null,
        approval_status: profile?.approval_status ?? null,
        query_error: profileError?.message ?? null,
      });

      return jsonResponse({
        success: false,
        error: "Pemeriksaan Admin gagal.",
        debug: {
          auth_user_id: user.id,
          profile_found: !!profile,
          profile_id: profile?.id ?? null,
          profile_role: profile?.role ?? null,
          approval_status: profile?.approval_status ?? null,
          query_error: profileError?.message ?? null,
        },
      }, 403);
    }

    const body = await req.json();
    const userId = body.user_id;
    const decision = body.decision;

    if (
      typeof userId !== "string" ||
      !["approved", "rejected"].includes(decision)
    ) {
      return jsonResponse({
        success: false,
        error: "User ID atau keputusan tidak valid.",
      }, 400);
    }

    const { data: staff, error: staffError } = await adminClient
      .from("profiles")
      .select("id, full_name, username, role, approval_status")
      .eq("id", userId)
      .eq("role", "staff")
      .eq("approval_status", "pending")
      .maybeSingle();

    if (staffError) {
      throw staffError;
    }

    if (!staff) {
      return jsonResponse({
        success: false,
        error: "Akun staf tidak ditemukan atau sudah diproses.",
      }, 404);
    }

    const { data: updatedStaff, error: updateError } =
      await adminClient
        .from("profiles")
        .update({
          approval_status: decision,
          approved_by: user.id,
        })
        .eq("id", userId)
        .eq("role", "staff")
        .eq("approval_status", "pending")
        .select("id, full_name, username, approval_status")
        .maybeSingle();

    if (updateError) {
      throw updateError;
    }

    if (!updatedStaff) {
      return jsonResponse({
        success: false,
        error: "Status akun staf sudah berubah.",
      }, 409);
    }

    return jsonResponse({
      success: true,
      message: decision === "approved"
        ? "Akun staf berhasil disetujui."
        : "Pendaftaran staf berhasil ditolak.",
      staff: updatedStaff,
    });

  } catch (error) {
    console.error("APPROVE STAFF ERROR:", error);

    return jsonResponse({
      success: false,
      error: error instanceof Error
        ? error.message
        : "Terjadi kesalahan server.",
    }, 500);
  }
});
