// Test accounts retain the same authenticated session when switching their spaces.
export function handleSpaceBack({mode,studioOpen=false,adminSubpage=false,memberSubpage=false,closeStudio,backAdmin,backMember,backToChooser}){
 if(studioOpen)return closeStudio();
 if(mode==='admin'&&adminSubpage)return backAdmin();
 if(mode==='member'&&memberSubpage)return backMember();
 return backToChooser();
}
