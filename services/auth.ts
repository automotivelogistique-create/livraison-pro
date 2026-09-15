// Gestion des comptes utilisateurs + session (stockage local sur l'appareil)
// Hash léger (djb2) : crypto.subtle est indisponible sur file:// (Capacitor),
// ce hash suffit pour une app interne (ne jamais stocker de mot de passe en clair).
const USERS_KEY = 'pointagepro_users';
const SESSION_KEY = 'pointagepro_session_user';

export interface User {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'user';
  passwordHash: string;
}

function hashPwd(pwd: string): string {
  let h = 5381;
  for (let i = 0; i < pwd.length; i++) {
    h = ((h << 5) + h) + pwd.charCodeAt(i);
    h = h & h;
  }
  return (h >>> 0).toString(16);
}

export function getUsers(): User[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveUsers(users: User[]) {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch {
    /* ignore */
  }
}

// Crée un compte admin par défaut au premier lancement (admin / admin)
export function ensureDefaultAdmin() {
  const users = getUsers();
  if (users.length === 0) {
    const admin: User = {
      id: 'USR-admin',
      username: 'admin',
      displayName: 'Administrateur',
      role: 'admin',
      passwordHash: hashPwd('admin'),
    };
    saveUsers([admin]);
  }
}

export function addUser(
  username: string,
  password: string,
  displayName: string,
  role: 'admin' | 'user' = 'user'
): { ok: boolean; error?: string } {
  const users = getUsers();
  if (!username.trim() || !password.trim()) {
    return { ok: false, error: 'Nom d’utilisateur et mot de passe requis' };
  }
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return { ok: false, error: 'Ce nom d’utilisateur existe déjà' };
  }
  const u: User = {
    id: `USR-${Date.now()}`,
    username: username.trim(),
    displayName: displayName.trim() || username.trim(),
    role,
    passwordHash: hashPwd(password),
  };
  users.push(u);
  saveUsers(users);
  return { ok: true };
}

export function verifyLogin(username: string, password: string): User | null {
  const users = getUsers();
  const u = users.find((x) => x.username.toLowerCase() === username.toLowerCase());
  if (u && u.passwordHash === hashPwd(password)) return u;
  return null;
}

export function getCurrentUser(): User | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCurrentUser(u: User | null) {
  try {
    if (u) localStorage.setItem(SESSION_KEY, JSON.stringify(u));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function deleteUser(id: string): { ok: boolean; error?: string } {
  const users = getUsers();
  if (users.length <= 1) {
    return { ok: false, error: 'Impossible de supprimer le dernier compte' };
  }
  const target = users.find((u) => u.id === id);
  if (target?.role === 'admin' && users.filter((u) => u.role === 'admin').length <= 1) {
    return { ok: false, error: 'Impossible de supprimer le dernier administrateur' };
  }
  saveUsers(users.filter((u) => u.id !== id));
  return { ok: true };
}

export function changePassword(id: string, newPwd: string) {
  const users = getUsers();
  const u = users.find((x) => x.id === id);
  if (!u || !newPwd.trim()) return;
  u.passwordHash = hashPwd(newPwd);
  saveUsers(users);
}

export function updateUserRole(id: string, newRole: 'admin' | 'user'): { ok: boolean; error?: string } {
  const users = getUsers();
  const u = users.find((x) => x.id === id);
  if (!u) return { ok: false, error: 'Utilisateur introuvable' };
  if (u.role === 'admin' && newRole === 'user' && users.filter((x) => x.role === 'admin').length <= 1) {
    return { ok: false, error: 'Impossible de retirer les droits du dernier administrateur' };
  }
  u.role = newRole;
  saveUsers(users);
  return { ok: true };
}
