import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { collection, doc, getDocsFromServer, query, runTransaction, where } from 'firebase/firestore';
import { auth, db, firestoreAppCheckHeaders, recordAuditLog } from './firebase';
import type { DeliveryTerm, Equipment, UserProfile } from '../types';
import { domain, type Row } from './sheetRecords';
import { planSync } from './sheetPlan';

import config from '../../firebase-applet-config.json';

// A leitura de documentos inexistentes é negada pelas regras. Crie sem permitir sobrescrita.
function encode(v: unknown): object {
  if (v === null) return {nullValue:null};
  if (typeof v === 'string') return {stringValue:v};
  if (typeof v === 'boolean') return {booleanValue:v};
  if (typeof v === 'number' && Number.isFinite(v)) return Number.isInteger(v) ? {integerValue:String(v)} : {doubleValue:v};
  if (Array.isArray(v)) return {arrayValue:{values:v.map(encode)}};
  if (typeof v === 'object') return {mapValue:{fields:fields(v)}};
  throw Error('Valor inválido na importação.');
}
function fields(data:object):object {
  return Object.fromEntries(Object.entries(data).filter(([,v])=>v!==undefined).map(([k,v])=>[k,encode(v)]));
}

export async function validateSheet(link:string) {
  const id = link.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/)?.[1] || '';
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id));
  if (Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('') !== '477ca3410b478a70d9cfa8e027d657dc196d48a4e8de02f4853bc3bd7ee8872b')
    throw Error('Use o link da planilha de controle de termos da Embrag.');
  return id;
}
const ranges = ['Estoque!A:E','Solicitacoes!A:D','Equipamentos!A:D',"'Termos Helpdesk'!A:L", 'Solicitacoes!F:H','Solicitacoes!N:N','Solicitacoes!Q:R','Solicitacoes!U:U'];
function check(user: UserProfile) {
  if (user.role !== 'admin' || user.corporateDomain !== domain || auth.currentUser?.uid !== user.uid ||
      auth.currentUser.email?.toLowerCase() !== user.email) throw Error('Entre como administrador da Embrag.');
}

export async function connectSheets(user: UserProfile) {
  check(user);
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/spreadsheets');
  provider.setCustomParameters({login_hint:user.email, hd:domain, prompt:'consent'});
  const result = await reauthenticateWithPopup(auth.currentUser!, provider);
  const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  if (!token) throw Error('O Google não autorizou a conexão.');
  return token;
}

async function sheets(api:string, token: string, path: string, body?: object) {
  const response = await fetch(api + path, {
    method: body ? 'POST' : 'GET',
    headers: {Authorization:'Bearer ' + token, ...(body && {'Content-Type':'application/json'})},
    body: body ? JSON.stringify(body) : undefined, cache:'no-store', signal:AbortSignal.timeout(30000)
  });
  if (response.status === 401) throw Error('Sessão expirada. Conecte a planilha novamente.');
  if (response.status === 403) throw Error('A conta precisa de permissão para editar a planilha da Embrag.');
  if (!response.ok) throw Error('Google Sheets (' + response.status + '). Confira as abas e tente novamente.');
  return response.json();
}

async function readTables(api:string, token: string): Promise<Row[][]> {
  const params = new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
  ranges.forEach(range => params.append('ranges',range));
  const data = await sheets(api,token, '/values:batchGet?' + params);
  const tables: Row[][] = data.valueRanges.map((r: {values:Row[]}) => r.values || []);
  [5,13,16,20].forEach((offset,i)=>tables[4+i].forEach((part,n)=>{
    if (tables[1][n]) part.forEach((v,j)=>tables[1][n][offset+j]=v);
  }));
  return tables.slice(0,4);
}

const canonical = (item: unknown): string => JSON.stringify(item, (_,v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a],[b]) => a.localeCompare(b))) : v);

export async function synchronize(user: UserProfile, token: string, link:string) {
  const api = 'https://sheets.googleapis.com/v4/spreadsheets/' + await validateSheet(link);
  check(user);
  const load = async (name:string) => (await getDocsFromServer(query(collection(db,name),
    where('tenantDomain','==',domain)))).docs.map(d => {
      if (d.id !== d.data().id) throw Error('Identificador divergente no estoque ou nos termos.');
      return d.data();
    });
  const [tables, inventory, terms] = await Promise.all([readTables(api,token),load('inventory'),load('delivery_terms')]);
  const {changes,outputs} = planSync(tables,inventory as Equipment[],terms as DeliveryTerm[],user);
  if (changes.length > 400) throw Error('Mais de 400 alterações. Divida a atualização em lotes menores.');
  if (outputs.length) {
    // Não grave por posição se alguém reordenou ou editou as linhas durante a leitura.
    if (JSON.stringify(tables) !== JSON.stringify(await readTables(api,token))) throw Error('A planilha mudou. Tente novamente.');
    check(user);
    await sheets(api,token,'/values:batchUpdate',{valueInputOption:'RAW',data:outputs.map(o => ({
      range:"'" + o.tab + "'!A" + (o.index+1), values:[o.row]
    }))});
  }
  if (changes.length) {
    check(user);
    const additions = changes.filter(c=>!c.before);
    if (additions.length) {
      const root = 'projects/' + config.projectId + '/databases/' + config.firestoreDatabaseId + '/documents';
      const writes = additions.map(c=>({
        update:{name:root + '/' + c.collection + '/' + c.value.id, fields:fields(c.value)},
        currentDocument:{exists:false}
      }));
      const [jwt, appCheckHeaders] = await Promise.all([
        auth.currentUser!.getIdToken(), firestoreAppCheckHeaders()
      ]);
      check(user);
      const result = await fetch('https://firestore.googleapis.com/v1/' + root + ':commit',{
        method:'POST',headers:{...appCheckHeaders,Authorization:'Bearer ' + jwt,'Content-Type':'application/json'},
        body:JSON.stringify({writes}),signal:AbortSignal.timeout(30000)
      });
      if (!result.ok) throw Error('Falha ao criar registros (' + result.status + '). Confira as permissões e sincronize novamente.');
    }
    const edits = changes.filter(c=>c.before);
    if (edits.length) await runTransaction(db, async tx => {
      const refs = edits.map(c => doc(db,c.collection,c.value.id));
      const fresh = await Promise.all(refs.map(ref => tx.get(ref)));
      fresh.forEach((snapshot,i) => {
        if (canonical(snapshot.data()) !== canonical(edits[i].before)) throw Error('O Helpdesk mudou. Sincronize novamente.');
        tx.set(refs[i],edits[i].value);
      });
    });
    recordAuditLog({id:'sync-' + crypto.randomUUID(), action:'gas_sync_performed',
      performedByUid:user.uid, performedByName:user.name, performedByEmail:user.email,
      performedByRole:user.role, timestamp:new Date().toISOString(),
      details:'Planilha Embrag: ' + changes.length + ' registros processados, ' + outputs.length + ' enviados.'});
  }
  return changes.length ? changes.length + ' registros processados. ' + outputs.length + ' enviados à planilha.' :
    'Planilha e Helpdesk conferidos. Nenhuma alteração pendente.';
}
