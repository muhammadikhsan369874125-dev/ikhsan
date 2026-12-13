import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://iaqbssfbjnjofndxoicx.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_7YyIxG-8AzwdL4LGIpBTeA_w8Jts-l';
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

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
    await supabase.auth.signOut();
    message.textContent = 'Profil akun belum tersedia. Hubungi admin.';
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

  const { data: profile, error } = await supabase.from('profiles')
    .select('full_name, role, username').eq('id', session.user.id).single();
  if (error || !profile) {
    await supabase.auth.signOut();
    message.textContent = 'Profil akun belum tersedia. Hubungi admin.';
    return;
  }
    const sessionName = document.getElementById('sessionName');
  if (sessionName) {
    sessionName.textContent = `${profile.full_name || profile.username || 'Pengguna'} · ${profile.role}`;
  }
  document.getElementById('authScreen').hidden = true;
  document.body.classList.add('authenticated');
  window.NAGA_SESSION = { userId: session.user.id, role: profile.role, username: profile.username };
  // Role-specific tools are hidden from staff; status confirmation remains available.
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
    const { data, error } = await supabase.functions.invoke('login-with-pin', { body: { username, pin } });
    if (error || !data?.token_hash) throw new Error(data?.error || 'Login gagal. Periksa username dan PIN.');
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
