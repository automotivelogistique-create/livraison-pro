import { Article } from '../types';

export const DEFAULT_ARTICLES: Article[] = [
  { id: 'ART-001', code: 'CBL-4X25', designation: 'Câble cuivre 4x25 mm²', category: 'Câble', weight: 2.35 },
  { id: 'ART-002', code: 'CBL-3X2.5', designation: 'Câble cuivre 3x2,5 mm²', category: 'Câble', weight: 0.45 },
  { id: 'ART-003', code: 'CBL-5X10', designation: 'Câble cuivre 5x10 mm²', category: 'Câble', weight: 1.65 },
  { id: 'ART-004', code: 'CBL-2X1.5', designation: 'Câble souple 2x1,5 mm²', category: 'Câble souple', weight: 0.28 },
  { id: 'ART-005', code: 'CBL-4X16', designation: 'Câble cuivre 4x16 mm²', category: 'Câble', weight: 1.55 },
  { id: 'ART-006', code: 'CBL-3X4', designation: 'Câble cuivre 3x4 mm²', category: 'Câble', weight: 0.72 },
  { id: 'ART-007', code: 'CBL-1X10', designation: 'Câble rigide 1x10 mm²', category: 'Câble rigide', weight: 0.95 },
  { id: 'ART-008', code: 'CBL-3X6', designation: 'Câble cuivre 3x6 mm²', category: 'Câble', weight: 1.02 },
];

const STORAGE_KEY = 'pointagepro_articles';

export const loadArticles = (): Article[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as Article[];
      if (Array.isArray(arr) && arr.length > 0) return arr;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_ARTICLES;
};

export const saveArticles = (articles: Article[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(articles));
  } catch {
    /* ignore */
  }
};

export const updateArticle = (id: string, data: Partial<Article>): Article | null => {
  const articles = loadArticles();
  const idx = articles.findIndex(a => a.id === id);
  if (idx < 0) return null;
  const updated = { ...articles[idx], ...data, id };
  articles[idx] = updated;
  saveArticles(articles);
  return updated;
};

export const deleteArticle = (id: string): boolean => {
  const articles = loadArticles();
  const next = articles.filter(a => a.id !== id);
  if (next.length === articles.length) return false;
  saveArticles(next);
  return true;
};

export const getArticleByCode = (articles: Article[], code: string): Article | undefined => {
  const target = String(code ?? '').trim().toUpperCase();
  if (!target) return undefined;
  return articles.find(a => a && String(a.code ?? '').trim().toUpperCase() === target);
};

export const formatWeight = (w: number): string =>
  `${w.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`;