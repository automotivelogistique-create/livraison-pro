export interface ColisValidationResult {
  isValid: boolean;
  missingFields: string[];
  errorMessage: string;
}

export function validateColisData(data: {
  cableCode?: string;
  qtyPerColis?: number;
  nbColis?: number;
  palette?: string;
}): ColisValidationResult {
  const missing: string[] = [];

  if (!data.cableCode?.trim()) missing.push('Code article');
  if (!data.nbColis || data.nbColis <= 0) missing.push('Nombre de colis');
  if (!data.qtyPerColis || data.qtyPerColis <= 0) missing.push('Quantité par colis');
  if (!data.palette?.trim()) missing.push('Assignation de palette');

  return {
    isValid: missing.length === 0,
    missingFields: missing,
    errorMessage: missing.length > 0
      ? `Champs obligatoires manquants : ${missing.join(', ')}.`
      : '',
  };
}