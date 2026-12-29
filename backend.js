import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://iaqbssfbjnjofndxoicx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlhcWJzc2Ziam5qb2ZuZHhvaWN4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNzA3NTIsImV4cCI6MjExMjY0Njc1Mn0.vwYmGrdJYwcH4-8W_oEfvd92hWw9VPuEWOdmdW7XWHs';
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
window.NAGA_SUPABASE = supabase;

const form = document.getElementById('authCard');
const message = document.getElementById('authMessage');
const submit = document.getElementById('authSubmit');

const showSession = async (session) => {
  if (!session) {
    document.body.classList.remove('authenticated');
    document.getElementById('authScreen').hidden = false;
    return;
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('full_name, role, username')
    .eq('id', session.user.id)
    .single();

  if (error || !profile) {
  const detail = error
    ? `${error.code || 'ERROR'}: ${error.message}`
    : 'Data profil tidak ditemukan untuk akun ini.';

  message.textContent = `Gagal membaca profil: ${detail}`;
  await supabase.auth.signOut();
  return;
  }

  const sessionName = document.getElementById('sessionName');
  if (sessionName) {
    sessionName.textContent =
      `${profile.full_name || profile.username || 'Pengguna'} · ${profile.role}`;
  }

  document.getElementById('authScreen').hidden = true;
  document.body.classList.add('authenticated');

  window.NAGA_SESSION = {
    userId: session.user.id,
    role: profile.role,
    username: profile.username
  };

  if (profile.role !== 'admin') {
    document.querySelector('.panel.tools')?.setAttribute('hidden', '');
  }
};

  
form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = document.getElementById('loginUsername').value.trim();
  const pin = document.getElementById('loginPin').value;
  submit.disabled = true;
  submit.textContent = 'Memeriksa...';
  message.textContent = '';
  try {
    const { data, error } = await supabase.functions.invoke('login-with-pin', {
  body: { username, pin }
});

if (error) {
  let detail = error.message || 'Permintaan login gagal.';

  if (error.context && typeof error.context.clone === 'function') {
    try {
      const response = await error.context.clone().json();
      detail = response.error || response.message || detail;
    } catch {}
  }

  throw new Error(detail);
}

if (!data?.token_hash) {
  throw new Error(data?.error || 'Server tidak mengirim token login.');
}
   
    const { data: verified, error: verifyError } = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' });
    if (verifyError) throw verifyError;
    await showSession(verified.session);
    document.getElementById('loginPin').value = '';
  } catch (error) {
    message.textContent = error.message || 'Login gagal. Coba kembali.';
  } finally {
    submit.disabled = false;
    submit.textContent = 'Masuk';
  }
});

document.getElementById('logoutButton')?.addEventListener('click', async () => {
  await supabase.auth.signOut();
  location.reload();
});

const { data: { session } } = await supabase.auth.getSession();
if (session) await showSession(session);
supabase.auth.onAuthStateChange((_event, nextSession) => { if (!nextSession) showSession(null); });
