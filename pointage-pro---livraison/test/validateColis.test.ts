/// <reference types="vitest/globals" />
import { validateColisData } from '../services/utils/validateColis';

describe('validateColisData', () => {
  it('should return valid when all fields are provided', () => {
    const result = validateColisData({
      cableCode: 'CBL-4X25',
      nbColis: 5,
      qtyPerColis: 10,
      palette: 'PAL-001'
    });
    expect(result.isValid).toBe(true);
    expect(result.missingFields).toEqual([]);
    expect(result.errorMessage).toBe('');
  });

  it('should return invalid when cableCode is missing', () => {
    const result = validateColisData({
      cableCode: '',
      nbColis: 5,
      qtyPerColis: 10,
      palette: 'PAL-001'
    });
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toContain('Code article');
    expect(result.errorMessage).toBe('Champs obligatoires manquants : Code article.');
  });

  it('should return invalid when nbColis is missing', () => {
    const result = validateColisData({
      cableCode: 'CBL-4X25',
      nbColis: 0,
      qtyPerColis: 10,
      palette: 'PAL-001'
    });
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toContain('Nombre de colis');
    expect(result.errorMessage).toBe('Champs obligatoires manquants : Nombre de colis.');
  });

  it('should return invalid when qtyPerColis is missing', () => {
    const result = validateColisData({
      cableCode: 'CBL-4X25',
      nbColis: 5,
      qtyPerColis: 0,
      palette: 'PAL-001'
    });
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toContain('Quantité par colis');
    expect(result.errorMessage).toBe('Champs obligatoires manquants : Quantité par colis.');
  });

  it('should return invalid when palette is missing', () => {
    const result = validateColisData({
      cableCode: 'CBL-4X25',
      nbColis: 5,
      qtyPerColis: 10,
      palette: ''
    });
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toContain('Assignation de palette');
    expect(result.errorMessage).toBe('Champs obligatoires manquants : Assignation de palette.');
  });

  it('should return invalid when multiple fields are missing', () => {
    const result = validateColisData({
      cableCode: '',
      nbColis: 0,
      qtyPerColis: 0,
      palette: ''
    });
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toEqual(['Code article', 'Nombre de colis', 'Quantité par colis', 'Assignation de palette']);
    expect(result.errorMessage).toBe('Champs obligatoires manquants : Code article, Nombre de colis, Quantité par colis, Assignation de palette.');
  });

  it('should handle whitespace-only values as missing', () => {
    const result = validateColisData({
      cableCode: '   ',
      nbColis: 5,
      qtyPerColis: 10,
      palette: '   '
    });
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toEqual(['Code article', 'Assignation de palette']);
  });

  it('should handle negative values as invalid', () => {
    const result = validateColisData({
      cableCode: 'CBL-4X25',
      nbColis: -1,
      qtyPerColis: -5,
      palette: 'PAL-001'
    });
    expect(result.isValid).toBe(false);
    expect(result.missingFields).toEqual(['Nombre de colis', 'Quantité par colis']);
  });
});