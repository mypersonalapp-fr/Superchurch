// SC-007: pure staging, never modifies directory or sends messages.
export function stageDelivery(assignments, directory){
 const members=new Map(directory.map(m=>[m.id,m])), queue=new Map(), alerts=new Map();
 for(const a of assignments){
  const m=members.get(a.member_id), label=m?.name||a.raw_name||a.training_name||a.member_id||'Nom non renseigné';
  const key=m?'member:'+m.id:'unresolved:'+String(label).normalize('NFC').trim().toLowerCase();
  const record=queue.get(key)||{key,member_id:m?.id||null,label,assignments:[],access:m?.auth_user_id?'linked':'unlinked',email:m?.email||null,status:'pending'};
  record.assignments.push({...a});queue.set(key,record);
  const reasons=[];
  if(!m)reasons.push('Fiche inexistante ou liaison non résolue');
  else {if(!m.email)reasons.push('E-mail manquant');else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email))reasons.push('E-mail invalide');if(!m.auth_user_id)reasons.push('Compte non lié');}
  if(reasons.length){record.status='blocked_delivery';alerts.set(key,{key,label,member_id:record.member_id,category:m?'fiche_incomplete':'fiche_non_resolue',reasons,status:'open',audience:['admin','afie'],action:'Corriger la fiche puis relancer',access:record.access});}
 }
 return {assignments:assignments.map(a=>({...a})),queue:[...queue.values()],alerts:[...alerts.values()]};
}
