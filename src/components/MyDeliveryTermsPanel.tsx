import React, { useState } from 'react';
import { CheckCircle2, Clock, FileText } from 'lucide-react';
import type { DeliveryTerm, UserProfile } from '../types';
import type { TenantBrand } from '../lib/tenants';
import { termStatusLabel, termsForRecipient } from '../features/terms/identity';
import { DeliveryTermModal } from './inventory/DeliveryTermModal';

interface MyDeliveryTermsPanelProps {
  terms: DeliveryTerm[];
  currentUser: UserProfile;
  brand?: TenantBrand;
  onSaveTerm: (term: DeliveryTerm) => Promise<void> | void;
}

export const MyDeliveryTermsPanel: React.FC<MyDeliveryTermsPanelProps> = ({
  terms,
  currentUser,
  brand,
  onSaveTerm,
}) => {
  const [selectedTerm, setSelectedTerm] = useState<DeliveryTerm | null>(null);
  const recipientTerms = termsForRecipient(terms, currentUser.email, currentUser.corporateDomain)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (recipientTerms.length === 0) return null;

  return (
    <>
      <section
        aria-labelledby="my-delivery-terms-heading"
        className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 dark:border-indigo-900/70 dark:bg-indigo-950/20"
      >
        <div className="mb-3 flex items-center gap-2">
          <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 id="my-delivery-terms-heading" className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Termos dos seus equipamentos
          </h2>
        </div>
        <ul className="space-y-2">
          {recipientTerms.map(term => {
            const signed = term.status === 'assinado';
            const pending = term.status === 'pendente' && !term.sourcePdfId;
            const statusLabel = pending
              ? 'Aguardando sua assinatura'
              : term.sourcePdfId && term.status === 'pendente'
                ? 'Documento disponível'
                : termStatusLabel(term.status);
            return (
              <li key={term.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 dark:bg-slate-900">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {term.equipmentName || 'Equipamento'} · {term.protocol}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                    {signed ? <CheckCircle2 className="h-3 w-3 text-emerald-500" /> : <Clock className="h-3 w-3 text-amber-500" />}
                    {statusLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (term.sourcePdfId) {
                      window.open(
                        'https://drive.google.com/file/d/' + encodeURIComponent(term.sourcePdfId) + '/view',
                        '_blank',
                        'noopener,noreferrer'
                      );
                    } else {
                      setSelectedTerm(term);
                    }
                  }}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  {term.sourcePdfId ? 'Abrir documento' : pending ? 'Revisar e assinar' : 'Visualizar termo'}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {selectedTerm && (
        <DeliveryTermModal
          key={selectedTerm.id}
          isOpen
          onClose={() => setSelectedTerm(null)}
          term={selectedTerm}
          brand={brand}
          currentUser={currentUser}
          onSaveTerm={onSaveTerm}
        />
      )}
    </>
  );
};
