import {mountSupplies} from '../js/core/supplies.js';
let role='mono',rows=[],n=0,photos={},catalog=[{id:'p',name:'Papier',emoji:'📄'},{id:'g',name:'Gommettes',emoji:'⭐'},{id:'f',name:'Feutres',emoji:'🖍️'}];const key=role=>role==='mono'?null:role;
const response=d=>new Response(JSON.stringify(d),{status:200});
window.fetch=async(url,opt)=>{
 const rpc=url.split('/rpc/')[1];if(!rpc)return response(catalog);
 let a=JSON.parse(opt.body),r=rows.find(x=>x.id===a.p_id);
 switch(rpc){
 case 'supply_role':return response(key(role));
 case 'supply_my':return response(rows.filter(r=>r.member_id===role));
 case 'supply_queue':return response({requests:rows.filter(r=>['pending','to_control','approved'].includes(r.status))});
 case 'supply_folders':return response({requests:rows.filter(r=>!['pending','to_control','approved'].includes(r.status))});
 case 'supply_stats':return response(rows.filter(r=>r.status==='reimbursed').map(r=>({month:'2027-01',group:'SK1',spent:r.amount,reimbursed:r.amount,n:1})));
 case 'supply_create':let id=String(++n);rows.push({id,member_id:role,who:'Sarah',needed_on:a.p_needed_on,status:'pending',items:a.p_items.map(i=>({...i,name:catalog.find(c=>c.id===i.item_id).name})),decision_due_at:'2027-01-03T17:00:00Z'});return response(id);
 case 'supply_decide':r.status=a.p_action==='manager_ok'?'to_control':a.p_action==='controller_ok'?'approved':'refused';r.approval_verified=r.status==='approved';break;
 case 'supply_buy_with_receipt':if(!a.p_jpeg_base64)throw new Error('Photo manquante');r.amount=r.items.reduce((s,i)=>s+i.qty*a.p_prices.find(p=>p.item_id===i.item_id).unit_price,0);r.receipt_available=true;photos[r.id]=a.p_jpeg_base64;r.status='bought';break;
 case 'supply_receipt':return response({available:true,base64:photos[r.id]});
 case 'supply_invoice_received':r.invoice_received=true;break;
 case 'supply_reimburse':r.status='reimbursed';r.receipt_expires_at='2027-02-01';break;
 case 'supply_cancel':case 'supply_cancel_manager':r.status='cancelled';break;
 case 'supply_refuse_refund':r.status='refund_refused';break;
 case 'supply_add_item':let it={id:'extra'+(++n),name:a.p_name,emoji:'📦'};catalog.push(it);return response(it);
 default:throw Error('Non implémenté '+rpc);
 }return response(null);
};
function mount(){mountSupplies(document.querySelector('#root'),{API:'https://demo.invalid',KEY:'fictif',getToken:()=>role})}
let sel=document.querySelector('#profile');sel.onchange=()=>{role=sel.value;mount()};mount();
