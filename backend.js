
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://iaqbssfbjnjofndxoicx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlhcWJzc2Ziam5qb2ZuZHhvaWN4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNzA3NTIsImV4cCI6MjExMjY0Njc1Mn0.vwYmGrdJYwcH4-8W_oEfvd92hWw9VPuEWOdmdW7XWHs';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

const form = document.getElementById('authCard');
const message = document.getElementById('authMessage');
const submit = document.getElementById('authSubmit');

let currentProfile = null;

function createProfileScreen() {
  if (document.getElementById('profileScreen')) return;

  const screen = document.createElement('section');
  screen.id = 'profileScreen';
  screen.hidden = true;

  Object.assign(screen.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '9999',
    background: '#101827',
    color: '#ffffff',
    padding: '24px',
    overflowY: 'auto',
    fontFamily: 'Arial, sans-serif'
  });

  const title = document.createElement('h2');
  title.textContent = 'Profil Pengguna';

  const description = document.createElement('p');
  description.textContent = 'Informasi akun Naga Swalayan';

  const card = document.createElement('div');
  Object.assign(card.style, {
    background: '#1e293b',
    borderRadius: '14px',
    padding: '20px',
    marginTop: '20px'
  });

  function addField(label, id) {
    const wrapper = document.createElement('div');
    wrapper.style.marginBottom = '20px';

    const heading = document.createElement('div');
    heading.textContent = label;
    heading.style.color = '#94a3b8';
    heading.style.fontSize = '13px';

    const value = document.createElement('div');
    value.id = id;
    value.textContent = '-';
    value.style.fontSize = '17px';
    value.style.marginTop = '6px';

    wrapper.append(heading, value);
    card.appendChild(wrapper);
  }

  addField('Nama lengkap', 'profileFullName');
  addField('Username', 'profileUsername');
  addField('Jabatan / Role', 'profileRole');
  addField('PIN', 'profilePin');

  const backButton = document.createElement('button');
  backButton.textContent = 'Kembali ke Dashboard';
  Object.assign(backButton.style, {
    width: '100%',
    padding: '14px',
    border: '0',
    borderRadius: '10px',
    background: '#2563eb',
    color: '#ffffff',
    fontSize: '15px',
    marginTop: '20px'
  });

  backButton.addEventListener('click', () => {
    screen.hidden = true;
    document.body.classList.add('authenticated');
  });

  screen.append(title, description, card, backButton);
  document.body.appendChild(screen);
}

function updateProfileScreen(profile) {
  createProfileScreen();

  document.getElementById('profileFullName').textContent =
    profile.full_name || '-';

  document.getElementById('profileUsername').textContent =
    profile.username || '-';

  document.getElementById('profileRole').textContent =
    profile.role || '-';

  // PIN tidak pernah dibaca dari database atau ditampilkan.
  document.getElementById('profilePin').textContent = '••••••';
}

function addProfileButton() {
  const sessionBar = document.getElementById('sessionBar');
  if (!sessionBar || document.getElementById('profileButton')) return;

  const button = document.createElement('button');
  button.id = 'profileButton';
  button.textContent = 'Profil';

  Object.assign(button.style, {
    padding: '8px 14px',
    marginLeft: '8px',
    borderRadius: '8px',
    border: '1px solid #64748b',
    background: '#1e293b',
    color: '#ffffff'
  });

  button.addEventListener('click', () => {
    if (!currentProfile) return;

    updateProfileScreen(currentProfile);
    document.body.classList.remove('authenticated');
    document.getElementById('profileScreen').hidden = false;
  });

  sessionBar.appendChild(button);
}

const showSession = async (session) => {
  if (!session) {
    currentProfile = null;
    window.NAGA_SESSION = null;

    document.getElementById('profileScreen')?.remove();
    document.getElementById('profileButton')?.remove();

    document.body.classList.remove('authenticated');

    const authScreen = document.getElementById('authScreen');
    if (authScreen) authScreen.hidden = false;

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

  currentProfile = profile;

  const sessionName = document.getElementById('sessionName');

  if (sessionName) {
    sessionName.textContent =
      `${profile.full_name || profile.username || 'Pengguna'} · ${profile.role}`;
  }

  const authScreen = document.getElementById('authScreen');
  if (authScreen) authScreen.hidden = true;

  document.getElementById('profileScreen')?.setAttribute('hidden', '');

  document.body.classList.add('authenticated');

  window.NAGA_SESSION = {
    userId: session.user.id,
    fullName: profile.full_name,
    role: profile.role,
    username: profile.username
  };

  if (profile.role !== 'admin') {
    document.querySelector('.panel.tools')?.setAttribute('hidden', '');
  } else {
    document.querySelector('.panel.tools')?.removeAttribute('hidden');
  }

  addProfileButton();
};

form?.addEventListener('submit', async (event) => {
  event.preventDefault();

  const username =
    document.getElementById('loginUsername').value.trim();

  const pin =
    document.getElementById('loginPin').value;

  submit.disabled = true;
  submit.textContent = 'Memeriksa...';
  message.textContent = '';

  try {
    const { data, error } = await supabase.functions.invoke(
      'login-with-pin',
      {
        body: { username, pin }
      }
    );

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

    const { data: verified, error: verifyError } =
      await supabase.auth.verifyOtp({
        token_hash: data.token_hash,
        type: 'magiclink'
      });

    if (verifyError) throw verifyError;

    await showSession(verified.session);

    document.getElementById('loginPin').value = '';

  } catch (error) {
    message.textContent =
      error.message || 'Login gagal. Coba kembali.';
  } finally {
    submit.disabled = false;
    submit.textContent = 'Masuk';
  }
});

document.getElementById('logoutButton')?.addEventListener(
  'click',
  async () => {
    await supabase.auth.signOut();
    location.reload();
  }
);

const {
  data: { session }
} = await supabase.auth.getSession();

if (session) {
  await showSession(session);
}

supabase.auth.onAuthStateChange((_event, nextSession) => {
  if (!nextSession) showSession(null);
});
