// Mini générateur .xlsx (zip sans compression + SpreadsheetML), sans dépendance : plusieurs onglets, en-têtes colorés, filtres, volets figés.
const te=new TextEncoder();
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=b=>{let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0};
const x=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
const col=i=>{let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
function zip(files){
 const chunks=[],central=[];let off=0;
 const u16=v=>[v&255,v>>>8&255],u32=v=>[v&255,v>>>8&255,v>>>16&255,v>>>24&255];
 for(const [name,data] of files){
  const nb=te.encode(name),crc=crc32(data),sz=data.length;
  const lh=new Uint8Array([0x50,0x4B,3,4,...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0x21),...u32(crc),...u32(sz),...u32(sz),...u16(nb.length),...u16(0)]);
  chunks.push(lh,nb,data);
  central.push(new Uint8Array([0x50,0x4B,1,2,...u16(20),...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0x21),...u32(crc),...u32(sz),...u32(sz),...u16(nb.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(off)]),nb);
  off+=lh.length+nb.length+sz;
 }
 const csz=central.reduce((a,c)=>a+c.length,0);
 const end=new Uint8Array([0x50,0x4B,5,6,...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(csz),...u32(off),...u16(0)]);
 return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
// sheets : [{name, rows:[[...]], widths:[...], filter:true}] ; la 1re ligne est l'en-tête.
// Tableaux croisés : feuille {pivot:{title,row,col,items,values,cells}} construite sur l'onglet opts.source.
// Les valeurs sont aussi écrites dans les cellules (lisibles partout) ; Excel actualise le TCD à l'ouverture.
function pivotParts(sheets,opts,add){
 const ps=sheets.map((s,i)=>({s,i})).filter(o=>o.s.pivot);if(!ps.length)return {ct:'',wb:'',rels:''};
 const src=sheets.find(s=>s.name===opts.source),head=src.rows[0],body=src.rows.slice(1),NS='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',X='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships/',CT='application/vnd.openxmlformats-officedocument.spreadsheetml.';
 const uniq=f=>[...new Set(body.map(r=>r[f]))];
 const shared={0:uniq(0),1:uniq(1)};
 const cache=head.map((n,f)=>{if(shared[f])return '<cacheField name="'+x(n)+'" numFmtId="0"><sharedItems count="'+shared[f].length+'">'+shared[f].map(v=>'<s v="'+x(v)+'"/>').join('')+'</sharedItems></cacheField>';const v=body.map(r=>r[f]);return '<cacheField name="'+x(n)+'" numFmtId="0"><sharedItems containsSemiMixedTypes="0" containsString="0" containsNumber="1" containsInteger="'+(v.every(Number.isInteger)?1:0)+'" minValue="'+Math.min(...v)+'" maxValue="'+Math.max(...v)+'"/></cacheField>'}).join('');
 add('xl/pivotCache/pivotCacheDefinition1.xml',X+'<pivotCacheDefinition '+NS+' r:id="rId1" refreshOnLoad="1" recordCount="'+body.length+'"><cacheSource type="worksheet"><worksheetSource ref="A1:'+col(head.length-1)+src.rows.length+'" sheet="'+x(src.name)+'"/></cacheSource><cacheFields count="'+head.length+'">'+cache+'</cacheFields></pivotCacheDefinition>');
 add('xl/pivotCache/pivotCacheRecords1.xml',X+'<pivotCacheRecords '+NS+' count="'+body.length+'">'+body.map(r=>'<r>'+r.map((v,f)=>shared[f]?'<x v="'+shared[f].indexOf(v)+'"/>':'<n v="'+v+'"/>').join('')+'</r>').join('')+'</pivotCacheRecords>');
 add('xl/pivotCache/_rels/pivotCacheDefinition1.xml.rels',X+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+R+'pivotCacheRecords" Target="pivotCacheRecords1.xml"/></Relationships>');
 let ct='<Override PartName="/xl/pivotCache/pivotCacheDefinition1.xml" ContentType="'+CT+'pivotCacheDefinition+xml"/><Override PartName="/xl/pivotCache/pivotCacheRecords1.xml" ContentType="'+CT+'pivotCacheRecords+xml"/>';
 ps.forEach(({s,i},n)=>{
  const p=s.pivot,rowF=p.row,colF=p.col,nv=p.values.length;
  const rowN=shared[rowF].length,colN=colF===null?nv:shared[colF].length+1;
  const fields=head.map((_,f)=>{const data=p.values.some(v=>v.field===f),axis=f===rowF?'axisRow':f===colF?'axisCol':null;
   return axis?'<pivotField axis="'+axis+'" showAll="0"><items count="'+(shared[f].length+1)+'">'+shared[f].map((_,k)=>'<item x="'+k+'"/>').join('')+'<item t="default"/></items></pivotField>':'<pivotField'+(data?' dataField="1"':'')+' showAll="0"/>'}).join('');
  const axisItems=len=>Array.from({length:len},(_,k)=>k?'<i><x v="'+k+'"/></i>':'<i><x/></i>').join('')+'<i t="grand"><x/></i>';
  const colPart=colF!==null?'<colFields count="1"><field x="'+colF+'"/></colFields><colItems count="'+colN+'">'+axisItems(shared[colF].length)+'</colItems>'
   :nv>1?'<colFields count="1"><field x="-2"/></colFields><colItems count="'+nv+'">'+p.values.map((_,k)=>k?'<i i="'+k+'"><x v="'+k+'"/></i>':'<i><x/></i>').join('')+'</colItems>':'<colItems count="1"><i/></colItems>';
  const first=colF!==null?1:0,lines=rowN+2+first;
  const loc='<location ref="A1:'+col(colN)+lines+'" firstHeaderRow="1" firstDataRow="'+(1+first)+'" firstDataCol="1"/>';
  add('xl/pivotTables/pivotTable'+(n+1)+'.xml',X+'<pivotTableDefinition '+NS+' name="'+p.title+'" cacheId="1" applyNumberFormats="0" applyBorderFormats="0" applyFontFormats="0" applyPatternFormats="0" applyAlignmentFormats="0" applyWidthHeightFormats="1" dataCaption="Valeurs" grandTotalCaption="Total général" rowHeaderCaption="'+x(head[rowF])+'"'+(colF!==null?' colHeaderCaption="'+x(head[colF])+'"':'')+' updatedVersion="6" minRefreshableVersion="3" useAutoFormatting="1" itemPrintTitles="1" createdVersion="6" indent="0" outline="1" outlineData="1">'+loc+'<pivotFields count="'+head.length+'">'+fields+'</pivotFields><rowFields count="1"><field x="'+rowF+'"/></rowFields><rowItems count="'+(rowN+1)+'">'+axisItems(rowN)+'</rowItems>'+colPart+'<dataFields count="'+nv+'">'+p.values.map(v=>'<dataField name="'+x(v.name)+'" fld="'+v.field+'"'+(v.average?' subtotal="average" numFmtId="2"':'')+' baseField="0" baseItem="0"/>').join('')+'</dataFields><pivotTableStyleInfo name="PivotStyleMedium12" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/></pivotTableDefinition>');
  add('xl/pivotTables/_rels/pivotTable'+(n+1)+'.xml.rels',X+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+R+'pivotCacheDefinition" Target="../pivotCache/pivotCacheDefinition1.xml"/></Relationships>');
  add('xl/worksheets/_rels/sheet'+(i+1)+'.xml.rels',X+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+R+'pivotTable" Target="../pivotTables/pivotTable'+(n+1)+'.xml"/></Relationships>');
  ct+='<Override PartName="/xl/pivotTables/pivotTable'+(n+1)+'.xml" ContentType="'+CT+'pivotTable+xml"/>';
  s.rows=p.cells;
 });
 const rid='rId'+(sheets.length+2);
 return {ct,wb:'<pivotCaches><pivotCache cacheId="1" r:id="'+rid+'"/></pivotCaches>',rels:'<Relationship Id="'+rid+'" Type="'+R+'pivotCacheDefinition" Target="pivotCache/pivotCacheDefinition1.xml"/>'};
}
export function makeXlsx(sheets,opts={}){
 const F=[];const add=(n,s)=>F.push([n,te.encode(s)]);
 const pv=pivotParts(sheets,opts,add);
 add('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+pv.ct+'</Types>');
 add('_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 add('xl/workbook.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheets.map((s,i)=>'<sheet name="'+x(s.name.slice(0,31))+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets>'+pv.wb+'</workbook>');
 add('xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'+pv.rels+'</Relationships>');
 add('xl/styles.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF7B2D8E"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
 sheets.forEach((s,si)=>{
  const nc=Math.max(...s.rows.map(r=>r.length));
  const rows=s.rows.map((r,ri)=>{const ht=ri>0&&s.wrap?.length?Math.min(240,Math.max(28,...s.wrap.map(i=>Math.ceil(String(r[i]??'').length/Math.max(10,s.widths?.[i]||60))*15))):0;return '<row r="'+(ri+1)+'"'+(ht?' ht="'+ht+'" customHeight="1"':'')+'>'+r.map((v,ci)=>{const ref=col(ci)+(ri+1),st=ri===0?' s="1"':s.wrap?.includes(ci)?' s="3"':'';if(typeof v==='number'&&isFinite(v))return '<c r="'+ref+'"'+(st||(Number.isInteger(v)?'':' s="2"'))+'><v>'+v+'</v></c>';if(v===''||v==null)return ri===0?'<c r="'+ref+'"'+st+'/>':'';return '<c r="'+ref+'"'+st+' t="inlineStr"><is><t xml:space="preserve">'+x(v)+'</t></is></c>'}).join('')+'</row>'}).join('');
  const w=(s.widths||[]).map((n,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+n+'" customWidth="1"/>').join('');
  add('xl/worksheets/sheet'+(si+1)+'.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"'+(si===0?' tabSelected="1"':'')+'>'+(s.pivot?'':'<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>')+'</sheetView></sheetViews>'+(w?'<cols>'+w+'</cols>':'')+'<sheetData>'+rows+'</sheetData>'+(s.filter&&s.rows.length>1?'<autoFilter ref="A1:'+col(nc-1)+s.rows.length+'"/>':'')+'</worksheet>');
 });
 return zip(F);
}
