// Somente emulador local, com projeto de demonstração e usuários sintéticos.
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { increment, runTransaction } from 'firebase/firestore';
import { getFirestore, connectFirestoreEmulator, doc, collection, getDoc, getDocs, query, where, setDoc, updateDoc, deleteDoc, setLogLevel, terminate } from 'firebase/firestore';
setLogLevel('silent');
const projectId='demo-helpdesk';
const clients=[];
const run=Date.now().toString();
const E='embrag.com.br', A='asbras.org.br';
function client(email,verified=true,name=email.split('@')[0]) {
  const db=getFirestore(initializeApp({projectId},String(clients.length)));
  connectFirestoreEmulator(db,'127.0.0.1',8193,{mockUserToken:{sub:email,email,email_verified:verified,name}});
  clients.push(db);
  return db;
}
const denied=p=>assert.rejects(p,e=>e.code==='permission-denied');
const write=(db,path,value)=>setDoc(doc(db,path),value);
const read=(db,path)=>getDoc(doc(db,path));
const list=(db,col,d,...rest)=>getDocs(query(collection(db,col),where('tenantDomain','==',d),...rest));
const admin=client('admin@'+E);
const role=(email,tenantDomain=E)=>({email,tenantDomain,role:'agent',assignedByEmail:'admin@'+E});
try {
  const agentEmail=run+'tech@'+E, agent=client(agentEmail);
  const rolePath='roles/'+agentEmail;
  await write(admin,rolePath,role(agentEmail));
  await list(admin,'roles',E);
  await denied(list(admin,'roles',A));
  await denied(write(admin,'roles/'+run+'@'+A,role(run+'@'+A)));
  await denied(write(admin,rolePath,role(agentEmail,A)));
  await denied(write(agent,rolePath,{...role(agentEmail),role:'admin'}));
  await denied(read(admin,'config/global'));
  await denied(write(admin,'config/global',{name:'legacy'}));
  await write(admin,'tenants/'+E,{name:'Teste'});
  await denied(write(admin,'tenants/'+A,{name:'Teste'}));
  await denied(read(client('other@example.org'),'tenants/example.org'));
  await denied(read(client('other@'+E,false),'tenants/'+E));
  for (const domain of [E,A]) {
    const id=run+domain, email=run+'@'+domain, user=client(email), other=client('other@'+domain);
    const foreign=client(run+'@'+(domain===E?A:E));
    const path='tickets/'+id;
    const ticket={tenantDomain:domain,id,requesterEmail:email,requesterUid:email,status:'novo'};
    await read(user,'roles/'+email);
    await read(user,'tenants/'+domain);
    await denied(read(foreign,'tenants/'+domain));
    await write(user,path,ticket);
    assert.ok((await read(user,path)).exists());
    await list(user,'tickets',domain,where('requesterEmail','==',email));
    await denied(read(other,path));
    await denied(read(foreign,path));
    await denied(write(foreign,path,ticket));
    await denied(list(user,'tickets',domain));
    const comment={ticketId:id,tenantDomain:domain,authorEmail:email,authorUid:email,isInternalNote:false};
    await write(user,path+'/comments/test',comment);
    // O cliente anterior gravava comentário e contador separadamente.
    await updateDoc(doc(user,path),{commentsCount:1,updatedAt:new Date().toISOString()});
    await denied(read(foreign,path+'/comments/test'));
    await getDocs(query(collection(user,path+'/comments'),where('isInternalNote','==',false)));
    if(domain===A) {
      await denied(read(admin,path));
      await denied(read(agent,path));
      await denied(updateDoc(doc(admin,path),{tenantDomain:E}));
      continue;
    }
    await list(agent,'tickets',domain);
    const internal=path+'/comments/internal';
    await write(agent,internal,{...comment,authorEmail:agentEmail,authorUid:agentEmail,isInternalNote:true});
    await read(agent,internal);
    await denied(read(user,internal));
    await denied(read(foreign,internal));
    const term='delivery_terms/'+id;
    await write(admin,term,{tenantDomain:E,recipientEmail:email,status:'pendente'});
    const forgedSignature={
      status:'assinado',
      signedAt:new Date().toISOString(),
      signatureDataUrl:'data:image/png;base64,ZmFrZQ==',
      signerEmail:email,
      signerName:'Admin impostor',
    };
    await denied(updateDoc(doc(admin,term),forgedSignature));
    await denied(updateDoc(doc(admin,term),{signatureDataUrl:forgedSignature.signatureDataUrl}));
    await denied(write(admin,'delivery_terms/'+id+'-forged',{
      tenantDomain:E,recipientEmail:email,...forgedSignature,
    }));
    await read(user,term);
    await denied(read(other,term));
    await denied(read(foreign,term));
    await denied(updateDoc(doc(user,term),{
      ...forgedSignature,
      signatureDataUrl:'data:text/html;base64,PGh0bWw+',
    }));
    await denied(updateDoc(doc(user,term),{
      ...forgedSignature,
      signerEmail:'other@'+E,
    }));
    await denied(updateDoc(doc(user,term),{
      ...forgedSignature,
      signerName:'Admin impostor',
    }));
    await updateDoc(doc(user,term),{
      status:'assinado',
      signedAt:new Date().toISOString(),
      signatureDataUrl:'data:image/png;base64,dGVzdGU=',
      signerEmail:email,
      signerName:email.split('@')[0],
    });
    await denied(updateDoc(doc(user,term),{status:'pendente'}));
    const log='audit_logs/'+id;
    await write(agent,log,{tenantDomain:E,performedByEmail:agentEmail});
    await read(admin,log);
    await denied(read(user,log));
    await denied(updateDoc(doc(admin,log),{details:'teste'}));
    await denied(deleteDoc(doc(admin,log)));
    const item='inventory/'+id;
    await write(admin,item,{tenantDomain:E,id});
    await read(agent,item);
    await denied(read(foreign,item));
    await denied(updateDoc(doc(agent,item),{status:'disponivel'}));
    const history='inventory_movements/'+id;
    const move=(location,auditId)=>runTransaction(admin,async tx=>{
      const ref=doc(admin,item);
      const equipment=(await tx.get(ref)).data();
      const actor={tenantDomain:E,performedByEmail:'admin@'+E,performedByUid:'admin@'+E};
      tx.set(ref,{...equipment,location});
      tx.set(doc(admin,history),{...actor,id,equipmentId:id,newLocation:location});
      tx.set(doc(admin,'audit_logs',auditId),{...actor,id:auditId,action:'equipment_moved'});
    });
    await move('A',id+'-ok');
    assert.equal((await read(agent,item)).data().location,'A');
    assert.equal((await read(agent,history)).data().newLocation,'A');
    assert.equal((await read(agent,log+'-ok')).data().action,'equipment_moved');
    // O histórico é imutável. Repetir o ID deve desfazer inclusive as outras gravações.
    await denied(move('B',id+'-duplicado'));
    assert.equal((await read(agent,item)).data().location,'A');
    assert.equal((await read(agent,history)).data().newLocation,'A');
    assert.equal((await list(agent,'audit_logs',E,where('id','==',id+'-duplicado'))).size,0);
    await denied(updateDoc(doc(agent,path),{requesterEmail:agentEmail}));
    const notice={tenantDomain:E,id,ticketId:id,recipientEmail:agentEmail,actorEmail:email,type:'created',read:false};
    const inbox='notifications/'+id;
    await write(agent,inbox,notice);
    await denied(read(user,inbox));
    await list(agent,'notifications',E,where('recipientEmail','==',agentEmail));
    await updateDoc(doc(agent,inbox),{read:true});
    await denied(write(user,inbox+'z',{...notice,id:id+'z',recipientEmail:run+'@'+A}));
    await updateDoc(doc(agent,path),{assignedToEmail:agentEmail});
    await write(user,inbox+'c',{...notice,id:id+'c',type:'new_comment'});
    await write(agent,inbox+'s',{...notice,id:id+'s',type:'assigned',actorEmail:agentEmail,recipientEmail:email});
    await updateDoc(doc(agent,path),{status:'em_atendimento',commentsCount:2});
    function reply(session,commentId){
      const createdAt=new Date().toISOString();
      return runTransaction(session,async tx=>{
        const ref=doc(session,path);
        assert.ok((await tx.get(ref)).exists());
        tx.set(doc(session,path+'/comments/'+commentId),{...comment,id:commentId,createdAt,content:'Teste'});
        tx.update(ref,{commentsCount:increment(1),lastCommentId:commentId,updatedAt:createdAt});
      });
    }
    await Promise.all([reply(user,'resposta-1'),reply(client(email),'resposta-2')]);
    const refreshed=(await read(agent,path)).data();
    assert.equal(refreshed.commentsCount,4);
    assert.equal(refreshed.status,'em_atendimento');
    for(const responseId of ['resposta-1','resposta-2']){
      assert.ok((await read(agent,path+'/comments/'+responseId)).exists());
    }
    await denied(updateDoc(doc(user,path),{commentsCount:5,lastCommentId:'sem-resposta'}));
    for(const status of ['aguardando_usuario','resolvido']) {
      await updateDoc(doc(agent,path),{status});
      await reply(user,'resposta-'+status);
      assert.equal((await read(user,path)).data().status,status);
    }
    assert.equal((await read(user,path)).data().commentsCount,6);
    for(const col of ['inventory','inventory_movements','delivery_terms','audit_logs']){
      await list(agent,col,E);
      await denied(list(admin,col,A));
      await denied(list(user,col,E));
    }
  }
  await deleteDoc(doc(admin,rolePath));
  console.log('OK isolamento, perfis, configurações, chamados, comentários, avisos, estoque, termos e auditoria');
} finally {await Promise.all(clients.map(terminate));}
