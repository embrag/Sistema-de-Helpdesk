import type { DeliveryTerm, Equipment, UserProfile } from '../types';
import { direction, domain, matches, originalTerms, stockFields, stockRecord, termHeaders, termRow, type Row } from './sheetRecords.ts';

type Change = { collection: 'inventory' | 'delivery_terms'; value: Equipment | DeliveryTerm; before?: Equipment | DeliveryTerm };
type Output = { tab: 'Estoque' | 'Termos Helpdesk'; index: number; row: Row };
const unique = (ids: string[]) => {
  if (ids.some(id => !id) || new Set(ids).size !== ids.length) throw Error('Identificador ausente ou duplicado. Confira a planilha.');
};
const meaningful = (row: Row) => row.some(cell => String(cell).trim());
const header = (rows: Row[], columns: string[]) => {
  if (columns.some((name, i) => rows[0]?.[i] !== name)) throw Error('Cabeçalhos inesperados na planilha. Confira as colunas.');
};

export function planSync(tables: Row[][], inventory: Equipment[], terms: DeliveryTerm[], user: UserProfile) {
  if (user.role !== 'admin' || user.corporateDomain !== domain ||
      [...inventory, ...terms].some(r => r.tenantDomain !== domain)) throw Error('Acesso restrito à administração da Embrag.');
  const [stock, requests, items, drafts] = tables;
  header(stock, ['id','revisao','dados_json','criado_em','atualizado_em']);
  header(requests, ['id','protocolo','criado_em','nome']);
  header(items, ['id','solicitacao_id','ordem','dados_json']);
  header(drafts, termHeaders);
  const changes: Change[] = [], outputs: Output[] = [];
  const available = [...inventory];
  const linked = new Set<string>();
  let nextStock = stock.length, nextTerm = drafts.length;
  const now = new Date().toISOString();
  const rows = stock.slice(1).filter(meaningful);
  unique(rows.map(r => String(r[0] || '')));
  for (const row of rows) {
    const remote = stockRecord(row);
    const local = inventory.find(e => e.sheetId === remote.sheetId || e.id === remote.id || e.id === remote.sheetId);
    if (!local) {
      if (available.some(e => matches(e, JSON.parse(String(row[2]))))) throw Error('Possível duplicidade de série ou patrimônio: ' + remote.internalCode);
      changes.push({collection:'inventory', value:remote});
      available.push(remote);
      continue;
    }
    if (linked.has(local.id)) throw Error('Mesmo equipamento em duas linhas.');
    linked.add(local.id);
    const fields = stockFields(local);
    const side = direction(local.syncedFields, fields, stockFields(remote));
    if (side === 'equal' && local.sheetRevision === remote.sheetRevision && local.syncedFields === fields) continue;
    let value: Equipment = {...local, sheetId:remote.sheetId, sheetRevision:remote.sheetRevision, syncedFields:fields};
    if (side === 'pull') {
      value = {...local, ...remote, id:local.id, internalCode:local.internalCode, condition:local.condition,
        entryDate:local.entryDate, createdAt:local.createdAt};
    } else if (side === 'push') {
      const raw = JSON.parse(String(row[2]));
      const data = JSON.parse(fields);
      if (data.tipo === remote.category) data.tipo = raw.tipo;
      value.sheetRevision = Number(row[1]) + 1;
      outputs.push({tab:'Estoque', index:stock.indexOf(row), row:[row[0],value.sheetRevision,JSON.stringify({...raw,...data}),row[3],now]});
    }
    available[available.indexOf(local)] = value;
    changes.push({collection:'inventory',before:local,value});
  }
  for (const local of inventory.filter(e => !linked.has(e.id))) {
    if (local.sheetId) throw Error('Item removido na planilha. Confira ' + local.internalCode + '.');
    const fields = stockFields(local);
    outputs.push({tab:'Estoque',index:nextStock++,row:[local.id,1,fields,local.createdAt,now]});
    changes.push({collection:'inventory',before:local,value:{...local,sheetId:local.id,sheetRevision:1,syncedFields:fields}});
  }
  const originals = originalTerms(requests.slice(1),items.slice(1),available);
  unique(originals.map(t => t.id));
  for (const value of originals) {
    const existing = terms.find(t => t.id === value.id);
    if (!existing) changes.push({collection:'delivery_terms',value});
    else if (existing.sourcePdfId !== value.sourcePdfId) throw Error('PDF original alterado: ' + value.protocol);
  }
  const draftRows = drafts.slice(1).filter(meaningful);
  unique(draftRows.map(r => String(r[0] || '')));
  const existingIds = new Set<string>();
  for (const row of draftRows) {
    const cells = termHeaders.map((_,i) => String(row[i] ?? ''));
    const [id,protocol,code,name,email,department,branch,status,createdAt,signedAt,accessories,notes] = cells;
    const local = terms.find(t => t.id === id);
    if (local?.sourcePdfId || !/^term-[\w-]+$/.test(id)) throw Error('Use um ID term- único na aba Termos Helpdesk.');
    existingIds.add(id);
    const remote = JSON.stringify(cells);
    if (local) {
      const current = JSON.stringify(termRow(local));
      const side = direction(local.syncedFields,current,remote);
      if (side === 'equal' && local.syncedFields === current) continue;
      if (side !== 'pull') {
        if (side === 'push') outputs.push({tab:'Termos Helpdesk',index:drafts.indexOf(row),row:termRow(local)});
        changes.push({collection:'delivery_terms',before:local,value:{...local,syncedFields:current}});
        continue;
      }
    }
    const eq = available.find(e => e.internalCode === code);
    if (!eq || !name || !protocol || !email.includes('@') || status !== 'pendente' || signedAt ||
        !Number.isFinite(Date.parse(createdAt)) || (local && (local.status !== 'pendente' || local.protocol !== protocol ||
        local.equipmentId !== eq.id || local.createdAt !== createdAt))) throw Error('Confira o termo ' + protocol + '. Somente rascunhos pendentes podem ser editados na planilha.');
    const list = JSON.parse(accessories || '[]');
    if (!Array.isArray(list) || list.some(x => typeof x !== 'string')) throw Error('Acessórios inválidos: ' + protocol);
    const value: DeliveryTerm = {
      id, protocol, tenantDomain:domain, equipmentCode:code, equipmentId:eq.id, equipmentName:eq.name,
      brand:eq.brand, model:eq.model, category:eq.category, condition:eq.condition, assetTag:eq.assetTag || '',
      serialNumber:eq.serialNumber || '', createdByUid:user.uid, createdByEmail:user.email, createdByName:user.name,
      declarationVersion:'rascunho', declarationText:'', createdAt, status:'pendente', ...local,
      recipientName:name, recipientEmail:email.trim().toLowerCase(), recipientDepartment:department,
      branch, accessories:list, conditionNotes:notes, syncedFields:remote
    };
    changes.push({collection:'delivery_terms',before:local,value});
  }
  for (const t of terms.filter(t => !t.sourcePdfId && !existingIds.has(t.id))) {
    if (t.syncedFields) throw Error('Termo removido da planilha: ' + t.protocol);
    outputs.push({tab:'Termos Helpdesk',index:nextTerm++,row:termRow(t)});
    changes.push({collection:'delivery_terms',before:t,value:{...t,syncedFields:JSON.stringify(termRow(t))}});
  }
  unique(changes.map(c=>c.collection + '/' + c.value.id));
  return {changes,outputs};
}
