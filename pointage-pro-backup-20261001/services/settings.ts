// Paramètres applicatifs (réglages généraux, stockage local)

const COMPANY_NAME_KEY = 'pointagepro_company_name';

export const DEFAULT_COMPANY_NAME = 'GD Logistics';

export function getCompanyName(): string {
  try {
    const raw = localStorage.getItem(COMPANY_NAME_KEY);
    return raw && raw.trim() ? raw.trim() : DEFAULT_COMPANY_NAME;
  } catch {
    return DEFAULT_COMPANY_NAME;
  }
}

export function setCompanyName(name: string): void {
  try {
    localStorage.setItem(COMPANY_NAME_KEY, name.trim());
  } catch {
    /* ignore */
  }
}