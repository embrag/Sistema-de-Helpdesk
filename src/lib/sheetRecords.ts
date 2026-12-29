import type { Equipment, DeliveryTerm, EquipmentCategory, EquipmentStatus } from '../types';

export type Row = (string | number | boolean)[];
export const domain = 'embrag.com.br';

export const termHeaders = ['id','protocolo','codigo','nome','email','setor','unidade','situacao','criado_em','assinado_em','acessorios','observacoes'];
const str = (v: unknown) => String(v ?? '').trim();
const key = (v: unknown) => str(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const states: Record<EquipmentStatus,string> = {
  disponivel: 'Disponível', em_uso: 'Em uso', reservado: 'Reservado', em_manutencao: 'Em manutenção', baixado: 'Baixado'
};
function category(value: string): EquipmentCategory {
  const s = key(value);
  if (/celular|smartphone/.test(s)) return 'smartphone';
  if (/acesso|access point/.test(s)) return 'access_point';
  if (/antena/.test(s)) return 'antena';
  return (['notebook','desktop','monitor','impressora','roteador','switch','servidor','periferico'] as const)
    .find(c => s.includes(c)) || 'outro';
}
function safeId(value: unknown) {
  const id = str(value);
  if (!/^[\w-]{1,150}$/.test(id)) throw Error('Identificador ausente ou inválido na planilha.');
  return id;
}
export function stockRecord(row: Row): Equipment {
  const id = safeId(row[0]);
  const data = JSON.parse(str(row[2]));
  const status = (Object.keys(states) as EquipmentStatus[]).find(k => key(states[k]) === key(data.situacao));
  if (!status || !Number.isInteger(Number(row[1])) || !row[3] || !row[4]) throw Error('Revise situação, datas e revisão do item ' + id);
  const updatedAt = new Date(str(row[4])).toISOString();
  const createdAt = new Date(str(row[3])).toISOString();
  const eq: Equipment = {
    id: 'gas-' + id, sheetId: id, sheetRevision: Number(row[1]), tenantDomain: domain,
    internalCode: 'GAS-' + id.slice(0, 12).toUpperCase(), assetTag: str(data.patrimonio),
    name: [data.tipo, data.marca, data.modelo].filter(Boolean).join(' ') || 'Equipamento',
    brand: str(data.marca), model: str(data.modelo), serialNumber: str(data.serie),
    category: category(data.tipo), status, condition: 'bom', branch: str(data.unidade),
    location: str(data.localizacao), department: str(data.setor), notes: str(data.observacoes),
    assignedTo: data.responsavel || data.email_responsavel ? {
      assignedToName: str(data.responsavel), assignedToEmail: str(data.email_responsavel),
      department: str(data.setor), assignedAt: updatedAt
    } : null,
    entryDate: createdAt.slice(0,10), createdAt, updatedAt
  };
  eq.syncedFields = stockFields(eq);
  return eq;
}
export function stockFields(e: Equipment) {
  return JSON.stringify({ tipo:e.category, marca:e.brand, modelo:e.model, serie:e.serialNumber || '',
    patrimonio:e.assetTag || '', situacao:states[e.status], responsavel:e.assignedTo?.assignedToName || '',
    email_responsavel:e.assignedTo?.assignedToEmail || '', unidade:e.branch, setor:e.department,
    localizacao:e.location, observacoes:e.notes || '' });
}
export function matches(e: Equipment, item: {serie?: string; patrimonio?: string}) {
  return Boolean((str(item.serie) && key(item.serie) === key(e.serialNumber)) ||
    (str(item.patrimonio) && key(item.patrimonio) === key(e.assetTag)));
}

export function originalTerms(requests: Row[], items: Row[], stock: Equipment[]): DeliveryTerm[] {
  return requests.filter(r => r[13] && r[16] && r[20]).map(r => {
    const linked = items.filter(i => i[1] === r[0]).map(i => {
      const data = JSON.parse(str(i[3]));
      const found = stock.filter(e => matches(e, data));
      if (found.length !== 1) throw Error('Confira série e patrimônio do termo ' + r[1]);
      return found[0];
    });
    const first = linked[0];
    if (!first) throw Error('Sem equipamento no termo ' + r[1]);
    return {
      id: 'gas-' + safeId(r[0]), protocol: str(r[1]), tenantDomain: domain,
      sourcePdfId: safeId(r[20]), equipmentIds: linked.map(e => e.id), equipmentId:first.id,
      equipmentCode: linked.map(e => e.internalCode).join(', '), equipmentName: linked.map(e => e.name).join(', '),
      brand:first.brand, model:first.model, category:first.category, condition:first.condition,
      recipientName:str(r[3]), recipientEmail:key(r[5]), recipientDepartment:str(r[6]), branch:str(r[7]),
      accessories:[], declarationVersion:'original', declarationText:'Consulte o documento original no Drive.',
      status:'assinado', signedAt:new Date(str(r[16])).toISOString(), createdAt:new Date(str(r[2])).toISOString(),
      createdByName:'Google Apps Script', createdByUid:'apps-script', createdByEmail:str(r[17])
    };
  });
}
export function termRow(t: DeliveryTerm): string[] {
  return [t.id,t.protocol,t.equipmentCode,t.recipientName,t.recipientEmail,t.recipientDepartment || '',
    t.branch,t.status,t.createdAt,t.signedAt || '',JSON.stringify(t.accessories),t.conditionNotes || ''];
}
export function direction(base: string | undefined, local: string, remote: string) {
  if (local === remote) return 'equal';
  if (base === local) return 'pull';
  if (base === remote) return 'push';
  throw Error('Conflito: registro alterado nos dois lados. Confira antes de sincronizar.');
}
