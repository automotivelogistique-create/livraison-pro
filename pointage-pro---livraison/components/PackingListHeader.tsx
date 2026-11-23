import React from 'react';
import { DeliverySession, Client, Expediteur } from '../types';

interface PackingListHeaderProps {
  session: DeliverySession;
  expediteurs: Expediteur[];
  clients: Client[];
  selectedExpediteurId: string;
  selectedClientId: string;
  onExpediteurChange: (id: string) => void;
  onClientChange: (id: string) => void;
  paletteNumber: string;
  invoiceNumber: string;
  onPaletteNumberChange: (value: string) => void;
  onInvoiceNumberChange: (value: string) => void;
}

export const PackingListHeader: React.FC<PackingListHeaderProps> = ({
  session,
  expediteurs,
  clients,
  selectedExpediteurId,
  selectedClientId,
  onExpediteurChange,
  onClientChange,
  paletteNumber,
  invoiceNumber,
  onPaletteNumberChange,
  onInvoiceNumberChange,
}) => {
  const selectedExpediteur = expediteurs.find(e => e.id === selectedExpediteurId);
  const selectedClient = clients.find(c => c.id === selectedClientId);

  const formatDate = (d?: string) => {
    if (!d) return new Date().toLocaleDateString('fr-FR');
    try {
      return new Date(d).toLocaleDateString('fr-FR');
    } catch {
      return d;
    }
  };

  return (
    <div className="pl-header">
      {/* En-tête principal */}
      <div className="pl-title-bar">
        <div className="pl-title-left">
          <h1 className="pl-title-text">LISTE DE COLISAGE / DISTINTA DI IMBALLAGGIO</h1>
          <p className="pl-subtitle">Document d'accompagnement export — Documento di trasporto</p>
        </div>
        <div className="pl-title-right">
          <div className="pl-meta-row">
            <span className="pl-meta-label">Date :</span>
            <span className="pl-meta-value">{formatDate(session.date)}</span>
          </div>
          <div className="pl-meta-row">
            <span className="pl-meta-label">Palette N° :</span>
            <input
              type="text"
              value={paletteNumber || (session.paletteId ? session.paletteId.replace('PAL-', '') : '')}
              onChange={e => onPaletteNumberChange(e.target.value)}
              className="pl-palette-input"
            />
          </div>
        </div>
      </div>

      {/* Sélecteurs (visible à l'écran, cachés à l'impression) */}
      <div className="pl-selectors">
        <div className="pl-selector-group">
          <label>EXPÉDITEUR</label>
          <select
            value={selectedExpediteurId}
            onChange={e => onExpediteurChange(e.target.value)}
            className="pl-selector"
          >
            <option value="">— Sélectionner —</option>
            {expediteurs.map(exp => (
              <option key={exp.id} value={exp.id}>{exp.name}</option>
            ))}
          </select>
        </div>
        <div className="pl-selector-group">
          <label>DESTINATAIRE</label>
          <select
            value={selectedClientId}
            onChange={e => onClientChange(e.target.value)}
            className="pl-selector"
          >
            <option value="">— Sélectionner —</option>
            {clients.map(cli => (
              <option key={cli.id} value={cli.id}>{cli.name}</option>
            ))}
          </select>
        </div>
        <div className="pl-selector-group">
          <label>FACTURE N°</label>
          <input
            type="text"
            value={invoiceNumber || session.invoiceNumber || ''}
            onChange={e => onInvoiceNumberChange(e.target.value)}
            placeholder="Ex: F26-051"
            className="pl-selector pl-selector-text"
          />
        </div>
      </div>

      {/* Adresse bloques */}
      <div className="pl-addresses">
        {/* Gauche: Expéditeur */}
        <div className="pl-address-col">
          <div className="pl-address-header">EXPÉDITEUR / MITTENDE</div>
          <div className="pl-address-body">
            {selectedExpediteur ? (
              <>
                <div className="pl-name-bold">{selectedExpediteur.name}</div>
                <div>{selectedExpediteur.address || '—'}</div>
                {selectedExpediteur.phone && (
                  <div>Tél. : {selectedExpediteur.phone}</div>
                )}
              </>
            ) : (
              <div className="pl-placeholder">— non défini —</div>
            )}
          </div>
        </div>

        {/* Droite: Destinataire */}
        <div className="pl-address-col">
          <div className="pl-address-header">DESTINATAIRE / DESTINATARIO</div>
          <div className="pl-address-body">
            {selectedClient ? (
              <>
                <div>Nom : {selectedClient.name}</div>
                <div>Adresse : {selectedClient.address || '—'}</div>
                <div>Ville : {selectedClient.city || '—'}</div>
                <div><strong>Pays / Paese :</strong> France</div>
              </>
            ) : (
              <>
                <div>Nom : — | Adresse : —</div>
                <div>Ville : —</div>
                <div><strong>Pays / Paese :</strong> France</div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
