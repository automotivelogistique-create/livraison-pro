import { GoogleGenAI } from "@google/genai";
import { ReconciliationStatus } from "../types";

const apiKey = process.env.API_KEY || '';
const ai = new GoogleGenAI({ apiKey });

export const generateDiscrepancyReport = async (
  reconciliationData: ReconciliationStatus[],
  paletteCount: number
): Promise<string> => {
  if (!apiKey) {
    return "Erreur: Clé API manquante. Veuillez configurer process.env.API_KEY.";
  }

  const issues = reconciliationData.filter(r => r.status !== 'MATCH');
  
  if (issues.length === 0) {
    return "Aucune anomalie détectée. La livraison est conforme.";
  }

  const issuesSummary = issues.map(issue => {
    return `- Cable: ${issue.item.cableCode} (Cmd: ${issue.item.orderNumber}): Attendu ${issue.item.expectedQuantity}, Scanné ${issue.scannedQuantity}. Écart: ${issue.diff}`;
  }).join('\n');

  const prompt = `
    Tu es un assistant logistique expert. Rédige un email professionnel et formel destiné au responsable de production ou au fournisseur.
    
    Contexte :
    - Nous avons reçu une livraison de ${paletteCount} palettes.
    - Suite au pointage, nous avons relevé des écarts par rapport à la facture/bon de commande.
    
    Voici les détails des anomalies détectées :
    ${issuesSummary}
    
    Instructions :
    1. Commence par résumer la situation globale (nombre d'erreurs).
    2. Liste clairement les articles manquants ou en surplus.
    3. Demande une régularisation (avoir ou livraison complémentaire).
    4. Reste courtois mais ferme.
    5. Utilise un formatage Markdown pour la lisibilité (gras, listes).
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    return response.text || "Erreur lors de la génération du rapport.";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "Une erreur est survenue lors de la communication avec l'IA.";
  }
};
