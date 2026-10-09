// Matrice de droits d'accès : chaque fonctionnalité est associée à une permission,
// accordée ou non selon le rôle de l'utilisateur connecté.
import { User } from './auth';

export type Permission =
  | 'VIEW_SESSIONS'
  | 'CREATE_SESSION'
  | 'EDIT_SESSION'
  | 'DELETE_SESSION'
  | 'CLOSE_SESSION'
  | 'SCAN_ARTICLES'
  | 'ADD_ENTITY'
  | 'EDIT_ENTITY'
  | 'DELETE_ENTITY'
  | 'IMPORT_EXCEL'
  | 'EXPORT_EXCEL'
  | 'MANAGE_SERVER'
  | 'MANAGE_USERS';

export const ROLE_PERMISSIONS: Record<'admin' | 'user', Permission[]> = {
  admin: [
    'VIEW_SESSIONS',
    'CREATE_SESSION',
    'EDIT_SESSION',
    'DELETE_SESSION',
    'CLOSE_SESSION',
    'SCAN_ARTICLES',
    'ADD_ENTITY',
    'EDIT_ENTITY',
    'DELETE_ENTITY',
    'IMPORT_EXCEL',
    'EXPORT_EXCEL',
    'MANAGE_SERVER',
    'MANAGE_USERS',
  ],
  user: [
    'VIEW_SESSIONS',
    'CREATE_SESSION',
    'EDIT_SESSION',
    'CLOSE_SESSION',
    'SCAN_ARTICLES',
    'ADD_ENTITY',
    'EDIT_ENTITY',
    'DELETE_ENTITY',
    'IMPORT_EXCEL',
    'EXPORT_EXCEL',
  ],
};

export function can(user: User | null, permission: Permission): boolean {
  if (!user) return false;
  const granted = ROLE_PERMISSIONS[user.role] || [];
  return granted.includes(permission);
}