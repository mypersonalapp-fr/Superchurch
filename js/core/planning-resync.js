// Pure eligibility and resync command preparation. Server must authenticate actor,
// resolve current published revision and member, and enforce transactional uniqueness.
export function prepareResync({actor,afieMemberId,member,alert,publication,history=[]}){
 if(!actor?.id||!(actor.role==='admin'||(afieMemberId&&actor.member_id===afieMemberId)))return {status:'forbidden'};
 if(!alert?.id||!member?.id||alert.member_id!==member.id||!member.auth_user_id||member.active!==true||member.profile_complete!==true)return {status:'blocked',reason:'Fiche ou rattachement incomplet'};
 if(member.email_required&& !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email||''))return {status:'blocked',reason:'E-mail requis absent ou invalide'};
 if(!publication?.id||publication.status!=='published'||publication.planning_id!==alert.planning_id||!publication.revision)return {status:'blocked',reason:'Version publiée indisponible'};
 const key=JSON.stringify([publication.planning_id,publication.revision,member.id]);
 if(history.some(x=>x.key===key&&x.status==='synchronized'))return {status:'already_synchronized',key};
 return {status:'ready',key,member_id:member.id,publication_id:publication.id,revision:publication.revision,actor_id:actor.id,alert_id:alert.id,notify_email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email||'')};
}
