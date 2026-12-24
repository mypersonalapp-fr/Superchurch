// Test-only notification capture. No network, email or push transport.
export function simulateNotifications(queue, publication){
 if(!publication?.id||!publication.revision)throw Error('Version requise');
 return queue.map(q=>({key:JSON.stringify([publication.id,publication.revision,q.key]),recipient:q.label,member_id:q.member_id,channel:'in_app',status:q.status==='pending'?'simulated':'blocked',title:'Ton planning est disponible',body:'Le planning '+publication.label+' est disponible dans ton espace personnel.',email:q.email||null,email_status:q.status==='pending'&&q.email?'simulated':'blocked',timestamp:new Date().toISOString(),simulation:true}));
}
