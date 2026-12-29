import assert from 'node:assert/strict';
import { planSync } from '../src/lib/sheetPlan.ts';
import { domain, termHeaders } from '../src/lib/sheetRecords.ts';
const user = {role:'admin',corporateDomain:domain};
const date = '2026-01-01T00:00:00.000Z';
const row = serie=>[serie,1,JSON.stringify({serie,tipo:'Notebook',situacao:'Disponível'}),date,date];
const tables = [
  [['id','revisao','dados_json','criado_em','atualizado_em'],row('A'),row('B')],
  [['id','protocolo','criado_em','nome']],
  [['id','solicitacao_id','ordem','dados_json']],
  [termHeaders]
];
const sync = (stock=[],terms=[])=>planSync(tables,stock,terms,user);
const stock = sync().changes.map(c=>c.value);
assert.equal(stock.length,2);
assert.equal(sync(stock).changes.length,0);
assert.throws(()=>planSync(tables,[],[],{...user,role:'user'}));
assert.throws(()=>sync([{...stock[0],tenantDomain:'other'}]));
const edited = [{...stock[0],brand:'local'},stock[1]];
assert.equal(sync(edited).outputs[0].row[1],2);
tables[0][1][2]=JSON.stringify({...JSON.parse(row('A')[2]),marca:'remote'});
assert.throws(()=>sync(edited),/Conflito/);
assert.equal(sync(stock).changes[0].value.brand,'remote');
tables[0][1]=row('A');
const request=['req','P1',date,'Teste'];
request[13]=true; request[16]=date; request[20]='pdf';
tables[1].push(request);
tables[2].push(['1','req',1,row('A')[2]],['2','req',2,row('B')[2]]);
const original=sync(stock).changes[0].value;
assert.deepEqual(original.equipmentIds,['gas-A','gas-B']);
assert.equal(sync(stock,[original]).outputs.length,0);
tables[3].push(['term-1','P2','GAS-A','Teste','test@example.org','','','pendente',date,'','[]','']);
const draft=sync(stock,[original]).changes[0].value;
assert.equal(sync(stock,[original,draft]).changes.length,0);
tables[3][1][7]='assinado';
assert.throws(()=>sync(stock,[original,draft]));
console.log('OK estoque, conflitos, acesso, vínculos e termos');
