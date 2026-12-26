const SESSION_CACHE_KEY = 'fsm_session_cache_v1';

export function detectDeviceChannel() {
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ua = navigator.userAgent.toLowerCase();

  if (/iphone|ipad|ipod/.test(ua)) return isStandalone ? 'ios_pwa' : 'ios_browser';
  if (/android/.test(ua)) return isStandalone ? 'android_pwa' : 'android_browser';
  if (window.innerWidth < 1024) return 'tablet';
  return 'web_desktop';
}

export async function signInWithProfile(supabase, email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;

  const { data: profile, error: pError } = await supabase
    .from('profiles')
    .select('id, full_name, role_id, active, custom_permissions')
    .eq('id', data.user.id)
    .single();

  if (pError || !profile?.active) {
    throw new Error('Usuario inactivo o sin perfil asignado.');
  }

  const session = {
    user: profile,
    channel: detectDeviceChannel(),
    cached_at: new Date().toISOString()
  };
  localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(session));
  return session;
}

export function getCachedSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_CACHE_KEY) || 'null');
  } catch {
    return null;
  }
}
