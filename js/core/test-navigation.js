// Test workspace only: one browser-history entry per actual screen.
export function createTestNavigation({history,location,listen,render,views}){
 const allowed=new Set(views), valid=x=>allowed.has(x)?x:null;
 const read=()=>valid(location.hash.slice(1));
 const base=()=>location.pathname+location.search;
 let current=null;
 function paint(){current=read();render(current)}
 function state(view,depth){return {scTestRoute:true,view,depth}}
 function url(view){return base()+(view?'#'+view:'')}
 function init(){
  const initial=read();
  if(!history.state?.scTestRoute){
   history.replaceState(state(null,0),'',url(null));
   if(initial)history.pushState(state(initial,1),'',url(initial));
  }
  paint();listen('popstate',paint);
 }
 function open(view){
  view=valid(view);
  if(view===current)return;
  history.pushState(state(view,(history.state?.depth||0)+1),'',url(view));paint();
 }
 function back(){
  if(!current)return false;
  if(history.state?.scTestRoute&&history.state.depth>0)history.back();
  else{history.replaceState(state(null,0),'',url(null));paint()}
  return true;
 }
 init();return {open,back,get current(){return current}};
}
