// Test workspace only. Internal Back uses a local screen stack, never a site-level redirect.
export function createTestNavigation({history,location,listen,render,views}){
 const allowed=new Set(views), valid=x=>allowed.has(x)?x:null;
 const read=()=>valid(location.hash.slice(1));
 const base=()=>location.pathname+location.search;
 let current=null;
 function paint(){current=read();render(current)}
 function state(view,trail=[]){return {scTestRoute:true,view,trail,depth:trail.length}}
 function trail(){const s=history.state;return Array.isArray(s?.trail)?s.trail.map(valid):current?[null]:[]}
 function url(view){return base()+(view?'#'+view:'')}
 function init(){
  const initial=read();
  if(!history.state?.scTestRoute){
   history.replaceState(state(null),'',url(null));
   if(initial)history.pushState(state(initial,[null]),'',url(initial));
  }
  paint();listen('popstate',paint);
 }
 function open(view){
  view=valid(view);
  if(view===current)return;
  history.pushState(state(view,[...trail(),current]),'',url(view));paint();
 }
 function back(){
  if(!current)return false;
  const stack=trail();const previous=stack.pop()??null;
  // In-app arrows cannot leave this document, even in iOS webviews that skip history entries.
  history.replaceState(state(previous,stack),'',url(previous));paint();
  return true;
 }
 init();return {open,back,get current(){return current}};
}

