// Test-only entry point: use the calling module's native tile, not a generic banner.
// Server authorization is still required by the test workspace.
export function configureTestWorkspaceLink(a){
 const returnToDirectory=new URLSearchParams(location.search).get('return')==='directory';
 a.href='tests/activities-preview.html?test=1'+(returnToDirectory?'#directory':'');
 const title=a.querySelector('strong'),subtitle=a.querySelector('small');
 if(title)title.textContent=returnToDirectory?'Retour au test':'Espace test';
 if(subtitle)subtitle.textContent=returnToDirectory?'Annuaire de test':'Import et diffusion';
 if(returnToDirectory)a.onclick=e=>{
  try{const from=new URL(document.referrer);if(from.origin===location.origin&&/\/tests\/activities-preview(?:\.html)?$/.test(from.pathname)){e.preventDefault();history.back();return}}catch{}
  e.preventDefault();location.replace(a.href);
 };
 return a;
}
