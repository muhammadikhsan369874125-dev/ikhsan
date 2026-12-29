# EXP AI — setup and deployment

EXP AI adds an authenticated Indonesian-language assistant to Exp Management.

## What is included
- Floating chat assistant in the web/Capacitor interface.
- Context snapshot from the existing local product list (maximum 250 rows).
- Authenticated Supabase Edge Function; the function checks the user's Supabase session and the `profiles.role` value.
- OpenAI Responses API call from the server only. The OpenAI key is never included in the APK or browser bundle.
- Store-specific guidance for cheese, single sausages/meatballs, frozen food, and Fiesta/So Good eggs.
- Light-mode brand wordmark contrast improvement.

## Required one-time configuration
The GitHub branch contains the source, but the AI cannot answer until the server-side provider key is configured.

1. In Supabase Dashboard, open Project Settings / Edge Functions / Secrets (or Edge Functions > Secrets).
2. Add `OPENAI_API_KEY` with an OpenAI API key that belongs to the project owner.
3. Optionally add `OPENAI_MODEL`. The default is `gpt-4.1-mini`.
4. Deploy Edge Function `exp-ai`. The GitHub Actions workflow now deploys it during the APK workflow; alternatively deploy the `supabase/functions/exp-ai` directory with Supabase CLI.
5. Rebuild the APK from the `feature/exp-ai-assistant` branch after the Edge Function is deployed.

The existing `SUPABASE_URL` and `SUPABASE_ANON_KEY` environment values are used for user-session verification. Never place an OpenAI key or Supabase secret/service-role key in frontend files.

## Current behavior and limitations
- Product context comes from the current device's local snapshot and imported calendar data. It is not yet a shared live query of a central product database.
- The assistant can explain and analyze; it cannot change product dates, mark items handled, create calendar events, or send notifications.
- Conversation history is held in memory in the current app session; it is not persisted to a server.
- The in-memory per-user throttle is a best-effort guard, not a durable distributed rate limiter.
- Before broad staff rollout, move product data and handling/audit records into shared Supabase tables with explicit RLS, and replace local-only status writes with audited server-side actions.

## NVIDIA Deep Learning reference
The NVIDIA Fundamentals of Deep Learning repository is used as a learning reference for neural networks and NLP concepts. It is not copied into the Android app and does not itself provide a ready-to-run conversational model. EXP AI uses a hosted language model for natural-language responses and the app's product snapshot as grounded context.

## Smoke test
1. Sign in with a valid admin/staff account.
2. Open Asisten EXP AI.
3. Ask: `Ringkas kondisi produk yang ada di aplikasi.`
4. Ask: `Produk mana yang perlu ditindaklanjuti paling dekat?`
5. Confirm the answer refers only to visible/imported app data and does not claim to have modified anything.
6. Test with no provider secret configured: the UI should show a clear configuration error rather than pretending to answer.
