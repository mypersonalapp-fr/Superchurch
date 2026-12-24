// Gestes de l'appli : tirer vers le bas pour actualiser, glisser depuis le bord gauche pour revenir.
(function(){
 if(!('ontouchstart' in window))return;
 const BACK=['#adBack','.mono-back','.st-back','.cnt-alback','.tm-back'];
 const vis=e=>e&&!e.hidden&&e.offsetParent!==null&&!e.disabled;
 const EMB=window.parent!==window;
 const docs=()=>EMB?[window.parent.document]:[document];
 const findBack=()=>{for(const d of docs()){const b=BACK.map(q=>[...d.querySelectorAll(q)].find(vis)).find(Boolean);if(b)return b}return null};
 let st=null,ind=null;
 const css=document.createElement('style');css.textContent='#scPtr{position:fixed;z-index:9990;left:50%;top:0;transform:translate(-50%,-50px);display:flex;align-items:center;gap:8px;padding:8px 16px;border:2px solid #fff;border-radius:18px;background:#fffcf8;box-shadow:0 5px 14px #4b208833;font:800 13px Nunito,Arial,sans-serif;color:#4a2a7a;pointer-events:none}#scPtr.load b{display:inline-block;animation:scr .7s linear infinite}@keyframes scr{to{transform:rotate(360deg)}}';document.head.append(css);
 const mk=()=>{ind=document.createElement('div');ind.id='scPtr';ind.innerHTML='<b>⟳</b><span>Actualisation…</span>';document.body.append(ind)};
 document.addEventListener('touchstart',e=>{
  if(e.touches.length!==1){st=null;return}
  const t=e.touches[0],tag=(e.target.tagName||'').toLowerCase();
  if(['input','textarea','select','iframe'].includes(tag)||(e.target.closest&&e.target.closest('.sc-sheet,iframe,[role=dialog]'))){st=null;return}
  if(t.clientX<30)st={mode:'back',x:t.clientX,y:t.clientY};
  else if(!EMB&&window.scrollY<=0)st={mode:'pull',x:t.clientX,y:t.clientY};
  else st=null;
 },{passive:true});
 document.addEventListener('touchmove',e=>{
  if(!st||st.mode!=='pull')return;
  const t=e.touches[0],dy=t.clientY-st.y,dx=t.clientX-st.x;
  if(dy<=0||Math.abs(dx)>40||window.scrollY>0){if(ind)ind.style.transform='translate(-50%,-50px)';return}
  if(!ind)mk();ind.style.transform='translate(-50%,'+(Math.min(dy*.5,70)-6)+'px)';
 },{passive:true});
 document.addEventListener('touchend',e=>{
  if(!st)return;const t=e.changedTouches[0],dx=t.clientX-st.x,dy=t.clientY-st.y,m=st.mode;st=null;
  if(m==='back'){if(dx>70&&Math.abs(dy)<60){const b=findBack();if(b)b.click()}return}
  if(m==='pull'){if(dy>110&&Math.abs(dx)<40&&window.scrollY<=0&&ind){ind.classList.add('load');ind.style.transform='translate(-50%,10px)';setTimeout(()=>location.reload(),500)}else if(ind)ind.style.transform='translate(-50%,-50px)'}
 },{passive:true});
 document.addEventListener('touchcancel',()=>{st=null;if(ind)ind.style.transform='translate(-50%,-50px)'},{passive:true});
})();
