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

  return (
    <div className="pp-packing-header">
      {/* Ligne 1: Expéditeur | Destinataire */}
      <div className="pp-header-row">
        <div className="pp-block pp-block-exp">
          <label className="pp-block-label">EXPÉDITEUR</label>
          <select
            value={selectedExpediteurId}
            onChange={e => onExpediteurChange(e.target.value)}
            className="pp-select"
          >
            <option value="">— Sélectionner —</option>
            {expediteurs.map(exp => (
              <option key={exp.id} value={exp.id}>{exp.name}</option>
            ))}
          </select>
          {selectedExpediteur && (
            <div className="pp-block-details">
              <div className="pp-detail-name">{selectedExpediteur.name}</div>
              {selectedExpediteur.address && <div>{selectedExpediteur.address}</div>}
              {(selectedExpediteur.city || session.expediteurCity) && (
                <div>{[selectedExpediteur.city, session.expediteurCity].filter(Boolean).join(' ')}</div>
              )}
              <div className="pp-detail-row">
                {selectedExpediteur.phone && <span>Tél: {selectedExpediteur.phone}</span>}
                {session.expediteurPhone && !selectedExpediteur.phone && <span>Tél: {session.expediteurPhone}</span>}
              </div>
              <div className="pp-detail-row">
                {selectedExpediteur.email && <span>{selectedExpediteur.email}</span>}
                {session.expediteurEmail && !selectedExpediteur.email && <span>{session.expediteurEmail}</span>}
              </div>
            </div>
          )}
        </div>

        <div className="pp-block pp-block-dest">
          <label className="pp-block-label">DESTINATAIRE</label>
          <select
            value={selectedClientId}
            onChange={e => onClientChange(e.target.value)}
            className="pp-select"
          >
            <option value="">— Sélectionner —</option>
            {clients.map(cli => (
              <option key={cli.id} value={cli.id}>{cli.name}</option>
            ))}
          </select>
          {selectedClient && (
            <div className="pp-block-details">
              <div className="pp-detail-name">{selectedClient.name}</div>
              {selectedClient.address && <div>{selectedClient.address}</div>}
              {(selectedClient.city || session.clientCity) && (
                <div>{[selectedClient.city, session.clientCity].filter(Boolean).join(' ')}</div>
              )}
              <div className="pp-detail-row">
                {selectedClient.phone && <span>Tél: {selectedClient.phone}</span>}
                {session.clientPhone && !selectedClient.phone && <span>Tél: {session.clientPhone}</span>}
              </div>
              <div className="pp-detail-row">
                {selectedClient.email && <span>{selectedClient.email}</span>}
                {session.clientEmail && !selectedClient.email && <span>{session.clientEmail}</span>}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Ligne 2: Numéro Palette | Facture */}
      <div className="pp-header-row">
        <div className="pp-block pp-block-palette">
          <label className="pp-block-label">N° PALETTE</label>
          <input
            type="text"
            value={paletteNumber}
            onChange={e => onPaletteNumberChange(e.target.value)}
            placeholder="Ex: PAL-001"
            className="pp-input"
          />
        </div>

        <div className="pp-block pp-block-facture">
          <label className="pp-block-label">FACTURE N°</label>
          <input
            type="text"
            value={invoiceNumber || session.invoiceNumber || ''}
            onChange={e => onInvoiceNumberChange(e.target.value)}
            placeholder="Ex: F26-051"
            className="pp-input"
          />
        </div>
      </div>

      {/* Infos session */}
      <div className="pp-session-info">
        <div className="pp-info-item">
          <span className="pp-info-label">Date:</span>
          <span className="pp-info-value">{session.date}</span>
        </div>
        <div className="pp-info-item">
          <span className="pp-info-label">Session ID:</span>
          <span className="pp-info-value">{session.id.slice(0, 8)}</span>
        </div>
        <div className="pp-info-item">
          <span className="pp-info-label">Préparé par:</span>
          <span className="pp-info-value">{session.prepareBy || '—'}</span>
        </div>
      </div>
    </div>
  );
};
