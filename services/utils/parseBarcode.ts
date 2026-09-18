export interface ParsedBarcode {
  cableCode: string;
  quantity: number;
  orderNumber: string;
  isValidFormat: boolean;
}

/**
 * Parse un code-barres douchette au format: CodeCable;Quantité;NuméroOrdre
 *
 * - Le découpage se fait STRICTEMENT sur le premier ';' rencontré.
 * - Le CodeCable peut contenir des caractères spéciaux (-, /, ., _, *, etc.)
 * - Les caractères de contrôle invisibles (\x00-\x1F, \x7F) sont supprimés.
 * - La quantité est extraite comme nombre entier suivant le premier ';'.
 * - Le NuméroOrdre est le reste après le deuxième ';' (ou vide si absent).
 */
export const parseBarcodeString = (raw: string): ParsedBarcode => {
  const clean = raw.replace(/[\x00-\x1F\x7F]+/g, '').trim();

  if (!clean) {
    return { cableCode: '', quantity: 0, orderNumber: '', isValidFormat: false };
  }

  let firstSep: number | undefined;
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === ';') {
      firstSep = i;
      break;
    }
  }

  if (firstSep === undefined) {
    return { cableCode: clean, quantity: 1, orderNumber: '', isValidFormat: true };
  }

  const cableCode = clean.slice(0, firstSep).trim();
  const remainder = clean.slice(firstSep + 1);

  const secondSep = remainder.indexOf(';');
  let rawQty: string;
  let orderNumber: string;

  if (secondSep === -1) {
    rawQty = remainder.trim();
    orderNumber = '';
  } else {
    rawQty = remainder.slice(0, secondSep).trim();
    orderNumber = remainder.slice(secondSep + 1).trim();
  }

  const quantity = parseInt(rawQty.replace(/[^0-9]/g, ''), 10) || 0;

  const isValidFormat = cableCode.length > 0 && quantity > 0;

  return {
    cableCode,
    quantity: isValidFormat ? quantity : 0,
    orderNumber,
    isValidFormat,
  };
};
