import type { SheetSyncState } from '../../lib/useSheetSync';
import React, { useState } from 'react';
import {
  RefreshCw,
  X,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  FileSpreadsheet,
  Download,
  Upload,
  ArrowRightLeft,
} from 'lucide-react';
import { Equipment, GoogleAppsScriptSyncConfig, UserProfile } from '../../types';

interface AppsScriptSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  sheetSync: SheetSyncState;
  config: GoogleAppsScriptSyncConfig;
  onSaveConfig: (config: GoogleAppsScriptSyncConfig) => void;
  equipments: Equipment[];
  onImportEquipments: (imported: Partial<Equipment>[]) => Promise<number>;
  currentUser: UserProfile;
}

export const AppsScriptSyncModal: React.FC<AppsScriptSyncModalProps> = ({
  isOpen,
  onClose,
  config,
  sheetSync,
  equipments,
  onImportEquipments,
}) => {
  if (!isOpen) return null;

  const [activeTab, setActiveTab] = useState<'sync' | 'import_export'>('sync');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [importText, setImportText] = useState('');
  const [importCount, setImportCount] = useState<number | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const handleExportJson = () => {
    // Format JSON in exact Google Apps Script stock format:
    // tipo, marca, modelo, serie, patrimonio, situacao, responsavel, email_responsavel, unidade, setor, localizacao, observacoes
    const payload = equipments.map((eq) => ({
      id: eq.id,
      tipo: eq.category,
      marca: eq.brand,
      modelo: eq.model,
      serie: eq.serialNumber || '',
      patrimonio: eq.assetTag || '',
      situacao: eq.status === 'em_uso' ? 'Em uso' : eq.status === 'disponivel' ? 'Disponível' : eq.status === 'em_manutencao' ? 'Em manutenção' : eq.status === 'reservado' ? 'Reservado' : 'Baixado',
      responsavel: eq.assignedTo?.assignedToName || '',
      email_responsavel: eq.assignedTo?.assignedToEmail || '',
      unidade: eq.branch,
      setor: eq.department,
      localizacao: eq.location,
      observacoes: eq.notes || '',
    }));

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `embrag_estoque_gas_export_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyExportPayload = () => {
    const payload = equipments.map((eq) => ({
      tipo: eq.category,
      marca: eq.brand,
      modelo: eq.model,
      serie: eq.serialNumber || '',
      patrimonio: eq.assetTag || '',
      situacao: eq.status === 'em_uso' ? 'Em uso' : eq.status === 'disponivel' ? 'Disponível' : eq.status === 'em_manutencao' ? 'Em manutenção' : eq.status === 'reservado' ? 'Reservado' : 'Baixado',
      responsavel: eq.assignedTo?.assignedToName || '',
      email_responsavel: eq.assignedTo?.assignedToEmail || '',
      unidade: eq.branch,
      setor: eq.department,
      localizacao: eq.location,
      observacoes: eq.notes || '',
    }));
    navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 2000);
  };

  const handleImportText = async () => {
    if (!importText.trim()) return;
    setIsImporting(true);
    setSyncError(null);

    try {
      let items: any[] = [];
      const trimmed = importText.trim();

      if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        const parsed = JSON.parse(trimmed);
        items = Array.isArray(parsed) ? parsed : [parsed];
      } else {
        // Parse CSV or TSV (copied from Google Sheets)
        const lines = trimmed.split('\n').filter((l) => l.trim().length > 0);
        if (lines.length > 1) {
          const separator = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
          const headers = lines[0].split(separator).map((h) => h.trim().toLowerCase());
          
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(separator).map((c) => c.trim());
            const obj: any = {};
            headers.forEach((h, idx) => {
              obj[h] = cols[idx] || '';
            });
            items.push(obj);
          }
        }
      }

      // Map to Equipment structure
      const mapped: Partial<Equipment>[] = items.map((it, idx) => {
        const tipoLower = String(it.tipo || it.categoria || it.kind || 'notebook').toLowerCase();
        let cat: any = 'notebook';
        if (tipoLower.includes('computador') || tipoLower.includes('desktop')) cat = 'desktop';
        else if (tipoLower.includes('celular') || tipoLower.includes('smartphone')) cat = 'smartphone';
        else if (tipoLower.includes('monitor')) cat = 'monitor';
        else if (tipoLower.includes('impressora')) cat = 'impressora';
        else if (tipoLower.includes('switch')) cat = 'switch';
        else if (tipoLower.includes('roteador')) cat = 'roteador';
        else if (tipoLower.includes('ponto') || tipoLower.includes('access point')) cat = 'access_point';
        else if (tipoLower.includes('antena')) cat = 'antena';
        else if (tipoLower.includes('servidor')) cat = 'servidor';

        const situacaoRaw = String(it.situacao || it.status || 'Disponível').toLowerCase();
        let status: any = 'disponivel';
        if (situacaoRaw.includes('uso')) status = 'em_uso';
        else if (situacaoRaw.includes('manuten')) status = 'em_manutencao';
        else if (situacaoRaw.includes('reserva')) status = 'reservado';
        else if (situacaoRaw.includes('baixa')) status = 'baixado';

        const responsavel = it.responsavel || it.responsável || it.assignedTo;
        const email = it.email_responsavel || it.email;

        return {
          internalCode: it.codigo || it.internalCode || `EQP-${Date.now() + idx}`,
          assetTag: it.patrimonio || it.patrimônio || it.assetTag || '',
          category: cat,
          brand: it.marca || it.fabricante || 'Não informada',
          model: it.modelo || 'Corporativo',
          name: `${it.marca || 'Equipamento'} ${it.modelo || ''}`.trim(),
          serialNumber: it.serie || it.série || it.serialNumber || '',
          status,
          condition: 'bom',
          branch: it.unidade || 'Matriz - São Paulo',
          department: it.setor || 'Operações',
          location: it.localizacao || it.localização || 'Estoque TI',
          assignedTo:
            status === 'em_uso' && responsavel
              ? {
                  assignedToName: responsavel,
                  assignedToEmail: email || '',
                  department: it.setor || '',
                  assignedAt: new Date().toISOString(),
                }
              : null,
          notes: it.observacoes || it.observações || '',
        };
      });

      const count = await onImportEquipments(mapped);
      setImportCount(count);
      setImportText('');
    } catch (e: any) {
      setSyncError(`Erro ao importar dados: ${e.message}`);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto text-slate-900 dark:text-slate-100">
      <div className="relative w-full max-w-3xl my-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-200 dark:border-emerald-800/60">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Estoque e termos de entrega</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sincronização de equipamentos, termos de entrega e painel administrativo da TI
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-100/50 dark:bg-slate-900/40 px-6 gap-2 pt-2">
          <button
            type="button"
            onClick={() => setActiveTab('sync')}
            className={`pb-3 px-3 text-xs font-semibold border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'sync'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Painel & Acesso Direto</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('import_export')}
            className={`pb-3 px-3 text-xs font-semibold border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'import_export'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Importação / Exportação</span>
          </button>


        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
          
          {sheetSync.status && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{sheetSync.status}</span>
            </div>
          )}

          {syncError && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{syncError}</span>
            </div>
          )}

          {activeTab === 'sync' && (sheetSync.enabled ? (
            <div className="space-y-4 text-sm">
              <p>O Helpdesk lê e atualiza a planilha do Apps Script da Embrag. A sincronização roda a cada minuto enquanto esta sessão estiver conectada e a página aberta.</p>
              <p>Os termos finalizados abrem o PDF original no Drive. Use a aba Termos Helpdesk para os rascunhos. Assinaturas e fotos ficam nos sistemas de origem.</p>
              <p>Exclusões não são propagadas. Em caso de conflito a sincronização é pausada.</p>
              {sheetSync.error && <p role="alert" className="text-rose-500">{sheetSync.error}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <input type="url" aria-label="Link da planilha da Embrag" placeholder="Cole o link da planilha de termos da Embrag" className="w-full rounded-lg border p-2 bg-transparent" value={sheetSync.link} disabled={sheetSync.connected || sheetSync.busy} onChange={e=>sheetSync.setLink(e.target.value)} />
                <button type="button" disabled={sheetSync.busy || !sheetSync.link.trim()} onClick={sheetSync.run}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">
                  {sheetSync.busy ? 'Sincronizando…' : sheetSync.connected ? 'Sincronizar agora' : 'Conectar Google e sincronizar'}
                </button>
                {sheetSync.connected && <button disabled={sheetSync.busy} onClick={sheetSync.disconnect}>Desconectar</button>}
              </div>
              <div className="flex flex-wrap gap-4 text-xs">
                {['estoque','ti','colaborador'].map(view => (
                  <a key={view} className="underline" target="_blank" rel="noreferrer" href={config.scriptUrl + '#' + view}>Apps Script · {view} ↗</a>
                ))}
              </div>
            </div>
          ) : <p>Não há planilha configurada para esta empresa.</p>)}

          {/* Tab 2: Import & Export */}
          {activeTab === 'import_export' && (
            <div className="space-y-5 text-xs">
              
              {/* Export area */}
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Download className="w-4 h-4 text-indigo-600" />
                    <h3 className="font-bold text-slate-900 dark:text-white">
                      Exportar para a Planilha do Google Apps Script
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {equipments.length} equipamentos prontos
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Gera a lista completa no formato de colunas do Google Apps Script (tipo, marca, modelo, série, patrimônio, situação, responsável, e-mail, unidade, setor, localização, observações).
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold shadow-sm transition-colors text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Baixar Arquivo JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyExportPayload}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg font-semibold transition-colors text-xs"
                  >
                    {copiedPayload ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedPayload ? 'Copiado!' : 'Copiar Dados para Colar'}</span>
                  </button>
                </div>
              </div>

              {/* Import area */}
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Upload className="w-4 h-4 text-emerald-600" />
                    <h3 className="font-bold text-slate-900 dark:text-white">
                      Importar Equipamentos da Planilha / Google Sheets
                    </h3>
                  </div>
                  {importCount !== null && (
                    <span className="text-xs font-bold text-emerald-600 font-mono">
                      ✓ {importCount} importados!
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Cole abaixo os dados copiados diretamente das linhas da Planilha Google (ou JSON do script) para cadastrar ou atualizar os aparelhos no Helpdesk:
                </p>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={4}
                  placeholder={`Cole aqui as linhas da Planilha Google (Ctrl+V) ou arquivo JSON:\nExemplo:\nNotebook\tDell\tLatitude 5430\tBR89201\tPAT-1082\tDisponível\tMatriz - SP\tTI\tBancada 01`}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs focus:ring-1 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  disabled={isImporting || !importText.trim()}
                  onClick={handleImportText}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-semibold shadow-sm transition-colors text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isImporting ? 'Processando importação...' : 'Importar Linhas para o Estoque'}</span>
                </button>
              </div>

            </div>
          )}

        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
          <span className="text-[11px] text-slate-500">
            Sincronização restrita à administração
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-semibold transition-colors"
          >
            Fechar
          </button>
        </div>

      </div>
    </div>
  );
};
