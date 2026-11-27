// ===== v1.1: logins & roles, split payments, tables/appointments, refunds, reports, CSV =====
let USER=null,PAYS=[],curHold=null,PEND=null,R=null,RD=[];
const RANK={cashier:1,manager:2,admin:3};
const can=r=>USER&&RANK[USER.role]>=r;
const HOLD={restaurant:'Table',clothing:'Hold',shoes:'Hold',hospital:'Appointment',hardware:'Quote',school:'Appointment'};
const HL=()=>HOLD[S.type]||'Table';
function sha256(s){
 const b=[...new TextEncoder().encode(s)],l=b.length*8;b.push(128);while(b.length%64!==56)b.push(0);
 for(let i=7;i>=0;i--)b.push(i>3?0:(l>>>(i*8))&255);
 const pr=[];for(let n=2;pr.length<64;n++)if(pr.every(p=>n%p))pr.push(n);
 const K=pr.map(p=>Math.floor((Math.cbrt(p)%1)*2**32)),H=pr.slice(0,8).map(p=>Math.floor((Math.sqrt(p)%1)*2**32));
 const R=(x,n)=>(x>>>n)|(x<<(32-n));
 for(let o=0;o<b.length;o+=64){const w=[];for(let i=0;i<16;i++)w[i]=(b[o+4*i]<<24)|(b[o+4*i+1]<<16)|(b[o+4*i+2]<<8)|b[o+4*i+3];
  for(let i=16;i<64;i++){const a=R(w[i-15],7)^R(w[i-15],18)^(w[i-15]>>>3),c=R(w[i-2],17)^R(w[i-2],19)^(w[i-2]>>>10);w[i]=(w[i-16]+a+w[i-7]+c)|0}
  let [a,B,c,d,e,f,g,h]=H;
  for(let i=0;i<64;i++){const t1=(h+(R(e,6)^R(e,11)^R(e,25))+((e&f)^(~e&g))+K[i]+w[i])|0,t2=((R(a,2)^R(a,13)^R(a,22))+((a&B)^(a&c)^(B&c)))|0;h=g;g=f;f=e;e=(d+t1)|0;d=c;c=B;B=a;a=(t1+t2)|0}
  [a,B,c,d,e,f,g,h].forEach((v,i)=>H[i]=(H[i]+v)|0)}
 return H.map(v=>(v>>>0).toString(16).padStart(8,'0')).join('');
}
// uses the browser's crypto when available, else the pure-JS fallback (same result)
const hash=async p=>{const m='upos:'+p;try{if(crypto.subtle)return[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(m)))].map(b=>b.toString(16).padStart(2,'0')).join('')}catch(e){}return sha256(m)};
const uuid=()=>crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:r&3|8).toString(16)});
const SAMPLE={restaurant:[['Burger','Mains',9.5],['Pizza','Mains',12],['Cola','Drinks',2],['Brownie','Desserts',4.5]],clothing:[['T-Shirt','Men',15],['Jeans','Women',40],['Kids Hoodie','Kids',22],['Belt','Accessories',12]],shoes:[['Running Shoes','Sports',60],['Sandals','Women',25],['Leather Boots','Men',85],['School Shoes','Kids',30]],hospital:[['Consultation','Consultation',30],['Blood Test','Lab',20],['X-Ray','Procedures',50],['Paracetamol','Pharmacy',3]],hardware:[['Hammer','Tools',12],['PVC Pipe 1m','Plumbing',5],['LED Bulb','Electrical',3],['Wall Paint 4L','Paint',28]],school:[['Tuition Fee','Tuition',250],['Bus Fee','Transport',40],['Textbook Set','Books',65],['Uniform','Uniform',35]]};
async function loadSamples(){
 const tr=P().track,st=(SAMPLE[S.type]||SAMPLE.restaurant).map(([n,c,p])=>['INSERT INTO items(name,category,price,cost,stock,track) VALUES(?,?,?,?,?,?)',[n,c,p,+(p*.6).toFixed(2),tr?50:0,tr]]);
 await invoke('db_batch',{stmts:st});render();
}

// ---------- login ----------
async function boot(){
 USER=null;await loadS();
 if(!S.type)return modal(`<h3>Welcome! What kind of business is this?</h3><div class="form">${Object.entries(PRESETS).map(([k,p])=>`<button class="btn" onclick="firstRun('${k}')">${p.label}</button>`).join('')}</div>`);
 const us=await q('SELECT id,name FROM users ORDER BY name');
 if(!us.length)return modal(`<h3>Create the owner account</h3><div class="form">${field('name','Your name')}${field('pin','PIN (4+ digits)','','password','inputmode="numeric"')}<div class="row"><button class="btn pri" onclick="makeAdmin()">Create</button></div></div>`);
 modal(`<h3>🔐 Sign in</h3><div class="form"><label>User<select id="f_user">${us.map(u=>`<option>${esc(u.name)}</option>`).join('')}</select></label>${field('pin','PIN','','password',`inputmode="numeric" onkeydown="if(event.key==='Enter')login()"`)}<div class="row"><button class="btn pri" onclick="login()">Sign in</button></div></div>`);
 setTimeout(()=>$('#f_pin')&&$('#f_pin').focus(),50);
}
async function firstRun(t){await setS('type',t);if(confirm('Load a few sample items so you can try the app? (You can delete them later.)'))await loadSamples();closeM();boot()}
async function makeAdmin(){
 const n=val('name'),p=val('pin');
 if(!n||!/^\d{4,}$/.test(p))return alert('Enter a name and a PIN of at least 4 digits');
 await x('INSERT INTO users(name,role,pin) VALUES(?,?,?)',[n,'admin',await hash(p)]);closeM();boot();
}
async function login(){
 const [u]=await q('SELECT * FROM users WHERE name=? AND pin=?',[val('user'),await hash(val('pin'))]);
 if(!u){$('#f_pin').value='';return alert('Wrong PIN')}
 USER=u;closeM();view='sell';cart=[];disc=0;curHold=null;render();
}
function logout(){cart=[];disc=0;curHold=null;$('#nav').innerHTML='';$('#main').innerHTML='';boot()}
render=async function(){
 if(!USER)return;
 const N=[['sell','Sell',1],['tables',HL()+'s',1],['items',P().item+'s',2],['customers',P().cust+'s',1],['sales','Sales',1],['reports','Reports',2],['users','Users',3],['settings','Settings',3]];
 $('#nav').innerHTML=`<h1>🧾 ${esc(S.name)}</h1>`+N.filter(n=>can(n[2])).map(([k,l])=>`<button class="${k===view?'on':''}" onclick="nav('${k}')">${l}</button>`).join('')+`<div style="margin-top:auto;padding:8px 10px;font-size:12px">👤 ${esc(USER.name)} (${USER.role})</div><button onclick="logout()">Sign out</button>`;
 await views[view]();
};

// ---------- tables / appointments (held orders) ----------
const _sell=views.sell;
views.sell=async()=>{
 await _sell();
 if(PEND){$('#cust').value=PEND.c||'';$('#ref').value=PEND.r||''}
 if(curHold)$('.cart').insertAdjacentHTML('afterbegin',`<div class="card" style="padding:8px 12px;background:var(--pri2)">📌 ${esc(curHold.label)}</div>`);
 PEND=null;
 if(!ITEMS.length)$('#grid').insertAdjacentHTML('beforeend','<div style="grid-column:1/-1;text-align:center"><button class="btn pri" onclick="loadSamples()">Load sample items</button></div>');
};
const _dc=drawCart;
drawCart=function(){_dc();$('#tot').insertAdjacentHTML('beforeend',`<button class="btn" style="width:100%;margin-top:6px" onclick="holdForm()">⏸ Save to ${HL().toLowerCase()}</button>`)};
function holdForm(){
 modal(`<h3>Save to ${HL().toLowerCase()}</h3><div class="form">${field('label',HL()+' name / number',curHold?curHold.label:'')}${field('appt','Date & time (optional)',curHold?curHold.appt||'':'','datetime-local')}<div class="row"><button class="btn" onclick="closeM()">Cancel</button><button class="btn pri" onclick="saveHold()">Save</button></div></div>`);
}
function newHold(){if(cart.length)return alert('Finish or save the current cart first');curHold=null;holdForm()}
async function saveHold(){
 const label=val('label');if(!label)return alert('Name is required');
 const data=JSON.stringify({cart,disc}),cu=$('#cust'),cid=cu&&cu.value?+cu.value:null,ref=$('#ref')?$('#ref').value:'';
 if(curHold)await x('UPDATE holds SET label=?,appt=?,customer_id=?,ref=?,data=? WHERE id=?',[label,val('appt'),cid,ref,data,curHold.id]);
 else await x('INSERT INTO holds(label,appt,customer_id,ref,data,created) VALUES(?,?,?,?,?,?)',[label,val('appt'),cid,ref,data,new Date().toISOString()]);
 cart=[];disc=0;curHold=null;closeM();nav('tables');
}
views.tables=async()=>{
 const r=await q(`SELECT h.*,c.name cn FROM holds h LEFT JOIN customers c ON c.id=h.customer_id ORDER BY (h.appt IS NULL OR h.appt=''),h.appt,h.created`);
 $('#main').innerHTML=`<div class="top"><h2>${HL()}s</h2><button class="btn pri" onclick="newHold()">+ New ${HL().toLowerCase()}</button></div><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">${r.map(h=>{const d=JSON.parse(h.data||'{"cart":[]}'),t=d.cart.reduce((a,l)=>a+l.price*l.qty,0);return `<div class="card"><b>${esc(h.label)}</b>${h.appt?`<br><small>🕒 ${when(h.appt)}</small>`:''}${h.cn?`<br><small>${esc(h.cn)}</small>`:''}<p style="margin:8px 0">${d.cart.length} items · <b>${money(t)}</b></p><button class="btn pri" onclick="openHold(${h.id})">Open</button> <button class="btn bad" onclick="delHold(${h.id})">Delete</button></div>`}).join('')||`<div class="empty">Nothing saved yet</div>`}</div>`;
};
async function openHold(id){
 if(cart.length&&!confirm('Replace the current cart?'))return;
 const [h]=await q('SELECT * FROM holds WHERE id=?',[id]),d=JSON.parse(h.data);
 cart=d.cart;disc=d.disc||0;curHold={id,label:h.label,appt:h.appt};PEND={c:h.customer_id,r:h.ref};nav('sell');
}
async function delHold(id){if(confirm('Delete this?')){await x('DELETE FROM holds WHERE id=?',[id]);render()}}

// ---------- split payments ----------
pay=function(method){if(!cart.length)return;PAYS=[{m:method,a:+calc().total.toFixed(2)}];payModal()};
function payModal(){
 const t=+calc().total.toFixed(2),paid=PAYS.reduce((a,p)=>a+(+p.a||0),0),diff=+(paid-t).toFixed(2);
 modal(`<h3>Payment · ${money(t)}</h3>${PAYS.map((p,i)=>`<div class="tr" style="gap:8px;margin-bottom:6px"><select onchange="PAYS[${i}].m=this.value">${['Cash','Card','Other'].map(m=>`<option ${m===p.m?'selected':''}>${m}</option>`).join('')}</select><input type="number" step="0.01" value="${p.a}" onchange="PAYS[${i}].a=+this.value;payModal()" style="width:130px">${PAYS.length>1?`<button class="btn bad" onclick="PAYS.splice(${i},1);payModal()">✕</button>`:''}</div>`).join('')}<button class="btn" onclick="PAYS.push({m:'Card',a:${Math.max(0,-diff)}});payModal()">+ Split payment</button><p style="margin-top:12px;font-weight:700" class="${diff<0?'low':''}">${diff<0?'Remaining: '+money(-diff):'Change due: '+money(diff)}</p><div class="row"><button class="btn" onclick="closeM()">Cancel</button><button class="btn pri" ${diff<0?'disabled':''} onclick="finishSale()">Confirm</button></div>`);
}
async function finishSale(){
 const c=calc(),id=uuid(),created=new Date().toISOString(),sel=$('#cust'),cid=sel.value?+sel.value:null,cname=cid?sel.selectedOptions[0].text:'Walk-in',ref=$('#ref').value.trim();
 const pays=PAYS.filter(p=>+p.a>0).map(p=>({m:p.m,a:+p.a}));
 const given=pays.reduce((a,p)=>a+p.a,0);let change=+(given-c.total).toFixed(2);const shown=change;
 for(const p of [...pays.filter(p=>p.m==='Cash'),...pays.filter(p=>p.m!=='Cash')]){const d=Math.min(change,p.a);p.a=+(p.a-d).toFixed(2);change=+(change-d).toFixed(2)}
 const real=pays.filter(p=>p.a>0.004),method=real.length>1?'Split':(real[0]||{m:'Cash'}).m;
 const st=[['INSERT INTO sales(id,created,customer_id,customer,ref,subtotal,discount,tax,total,method,user) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[id,created,cid,cname,ref,c.sub,c.d,c.tax,c.total,method,USER.name]]];
 real.forEach(p=>st.push(['INSERT INTO payments(sale_id,method,amount) VALUES(?,?,?)',[id,p.m,p.a]]));
 cart.forEach(l=>{st.push(['INSERT INTO sale_items(sale_id,item_id,name,qty,price) VALUES(?,?,?,?,?)',[id,l.id,l.name,l.qty,l.price]]);if(l.track)st.push(['UPDATE items SET stock=stock-? WHERE id=?',[l.qty,l.id]])});
 if(curHold)st.push(['DELETE FROM holds WHERE id=?',[curHold.id]]);
 try{await invoke('db_batch',{stmts:st})}catch(e){return err(e)}
 const r={id,created,customer:cname,ref,method,...c,lines:cart.map(l=>({name:l.name,qty:l.qty,price:l.price}))};
 cart=[];disc=0;curHold=null;
 modal(`<h3>✅ Sale complete</h3><p class="total">${money(r.total)}</p><p style="color:var(--mute)">${method}${shown>0?' · change '+money(shown):''}</p><div class="row"><button class="btn" onclick="closeM();render()">New sale</button><button class="btn pri" onclick='closeM();printR(${JSON.stringify(r)});render()'>Print receipt</button></div>`);
}

// ---------- sale detail, returns & refunds ----------
reprint=async function(id){
 const [s]=await q('SELECT * FROM sales WHERE id=?',[id]),L=await q('SELECT * FROM sale_items WHERE sale_id=?',[id]),Pm=await q('SELECT method,amount FROM payments WHERE sale_id=?',[id]),Rf=await q('SELECT amount FROM refunds WHERE sale_id=?',[id]);
 const ratio=s.subtotal>0?s.total/s.subtotal:1;
 modal(`<h3>${when(s.created)}</h3><p style="color:var(--mute)">${esc(s.customer)} · by ${esc(s.user||'—')} · ${Pm.map(p=>p.method+' '+money(p.amount)).join(', ')||s.method}</p><table>${L.map(l=>{const left=l.qty-(l.refunded||0);return `<tr><td>${esc(l.name)}<br><small>${money(l.price)} × ${l.qty}${l.refunded?` · returned ${l.refunded}`:''}</small></td><td>${can(2)&&left>0?`Return <input class="rq" type="number" min="0" max="${left}" value="0" data-id="${l.id}" data-item="${l.item_id}" data-p="${l.price*ratio}" style="width:70px">`:''}</td></tr>`}).join('')}</table><p style="margin-top:8px"><b>Total ${money(s.total)}</b>${Rf.length?` · Refunded ${money(Rf.reduce((a,r)=>a+r.amount,0))}`:''}</p>${can(2)?`<div class="form" style="margin-top:8px">${field('reason','Refund reason (optional)')}</div>`:''}<div class="row"><button class="btn" onclick="closeM()">Close</button><button class="btn" onclick="rePrint('${s.id}')">Reprint</button>${can(2)?`<button class="btn pri" onclick="doRefund('${s.id}')">Refund selected</button>`:''}</div>`);
};
async function rePrint(id){
 const [s]=await q('SELECT * FROM sales WHERE id=?',[id]),l=await q('SELECT name,qty,price FROM sale_items WHERE sale_id=?',[id]);
 closeM();printR({...s,sub:s.subtotal,d:s.discount,lines:l});
}
async function doRefund(id){
 const rows=[...document.querySelectorAll('.rq')].map(e=>({id:+e.dataset.id,item:+e.dataset.item,p:+e.dataset.p,q:Math.min(+e.max,Math.max(0,+e.value||0))})).filter(r=>r.q>0);
 if(!rows.length)return alert('Enter a quantity to return');
 const amt=rows.reduce((a,r)=>a+r.q*r.p,0);
 if(!confirm('Refund '+money(amt)+'?'))return;
 const st=[['INSERT INTO refunds(sale_id,created,user,amount,reason) VALUES(?,?,?,?,?)',[id,new Date().toISOString(),USER.name,amt,val('reason')]]];
 rows.forEach(r=>{st.push(['UPDATE sale_items SET refunded=COALESCE(refunded,0)+? WHERE id=?',[r.q,r.id]]);st.push(['UPDATE items SET stock=stock+? WHERE id=? AND track=1',[r.q,r.item]])});
 try{await invoke('db_batch',{stmts:st})}catch(e){return err(e)}
 closeM();alert('Refunded '+money(amt));render();
}

// ---------- CSV ----------
const csv=rows=>'\ufeff'+rows.map(r=>r.map(v=>{v=String(v??'');return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n');
const tab=(rows,cols)=>[cols.map(c=>c[0]),...rows.map(r=>cols.map(c=>r[c[1]]))];
async function exportCSV(name,rows){try{alert('Saved to:\n'+await invoke('save_export',{name:name+'-'+new Date().toISOString().slice(0,10)+'.csv',content:csv(rows)}))}catch(e){err(e)}}
async function expSales(){
 const r=await q(`SELECT s.created,s.id,s.customer,s.ref,s.user,s.method,s.subtotal,s.discount,s.tax,s.total,(SELECT COALESCE(SUM(amount),0) FROM refunds f WHERE f.sale_id=s.id) refunded FROM sales s WHERE date(s.created,'localtime') BETWEEN ? AND ? ORDER BY s.created`,[R.from,R.to]);
 r.forEach(x=>x.created=when(x.created));
 exportCSV('sales',tab(r,[['Date','created'],['Sale ID','id'],['Customer','customer'],['Ref','ref'],['Cashier','user'],['Method','method'],['Subtotal','subtotal'],['Discount','discount'],['Tax','tax'],['Total','total'],['Refunded','refunded']]));
}
async function expItems(){exportCSV('items',tab(await q('SELECT * FROM items WHERE active=1 ORDER BY name'),[['Name','name'],['Category','category'],['Price','price'],['Cost','cost'],['Stock','stock'],['Barcode','barcode']]))}
async function expCust(){exportCSV('customers',tab(await q('SELECT * FROM customers ORDER BY name'),[['Name','name'],['Phone','phone'],['ID / Note','ref']]))}
const expDaily=()=>exportCSV('daily-sales',tab(RD,[['Date','d'],['Orders','n'],['Total','t']]));

// ---------- reports ----------
views.reports=async()=>{
 if(!R){const d=new Date(),p=n=>String(n).padStart(2,'0'),t=`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;R={from:t.slice(0,8)+'01',to:t}}
 const a=[R.from,R.to],G="date(s.created,'localtime') BETWEEN ? AND ?";
 const [T]=await q(`SELECT COUNT(*) n,COALESCE(SUM(subtotal),0) sub,COALESCE(SUM(discount),0) d,COALESCE(SUM(tax),0) t,COALESCE(SUM(total),0) tot FROM sales s WHERE ${G}`,a);
 const [Rf]=await q("SELECT COALESCE(SUM(amount),0) a FROM refunds WHERE date(created,'localtime') BETWEEN ? AND ?",a);
 const M=await q(`SELECT p.method m,SUM(p.amount) a FROM payments p JOIN sales s ON s.id=p.sale_id WHERE ${G} GROUP BY p.method`,a);
 const D=await q(`SELECT date(s.created,'localtime') d,COUNT(*) n,SUM(s.total) t FROM sales s WHERE ${G} GROUP BY d ORDER BY d`,a);
 const I=await q(`SELECT si.name,SUM(si.qty-COALESCE(si.refunded,0)) q,SUM((si.qty-COALESCE(si.refunded,0))*si.price) r FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE ${G} GROUP BY si.name ORDER BY r DESC LIMIT 10`,a);
 const U=await q(`SELECT COALESCE(s.user,'—') u,COUNT(*) n,SUM(s.total) t FROM sales s WHERE ${G} GROUP BY u ORDER BY t DESC`,a);
 RD=D;const mx=Math.max(1,...D.map(r=>r.t)),net=T.tot-Rf.a;
 const box=(h,rows)=>`<div class="card"><b>${h}</b><table style="margin-top:8px">${rows.join('')||'<tr><td class="empty">No data</td></tr>'}</table></div>`;
 $('#main').innerHTML=`<div class="top"><h2>Reports</h2><div style="display:flex;gap:8px;align-items:center"><input type="date" style="width:auto" value="${R.from}" onchange="R.from=this.value;render()"> to <input type="date" style="width:auto" value="${R.to}" onchange="R.to=this.value;render()"></div></div>
 <div class="stats"><div class="card stat"><small>Net sales</small><b>${money(net)}</b></div><div class="card stat"><small>Orders · avg</small><b>${T.n} · ${money(T.n?T.tot/T.n:0)}</b></div><div class="card stat"><small>Discounts · Tax</small><b>${money(T.d)} · ${money(T.t)}</b></div><div class="card stat"><small>Refunds</small><b class="${Rf.a?'low':''}">${money(Rf.a)}</b></div></div>
 <div class="card" style="margin-bottom:12px"><b>Daily sales</b><div style="display:flex;align-items:end;gap:4px;height:120px;margin-top:10px">${D.map(r=>`<div title="${r.d}: ${money(r.t)}" style="flex:1;background:var(--pri);border-radius:4px 4px 0 0;height:${r.t/mx*100}%"></div>`).join('')||'<span class="empty">No data</span>'}</div></div>
 <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:12px">${box('By payment method',M.map(r=>`<tr><td>${r.m}</td><td>${money(r.a)}</td></tr>`))}${box('Top items',I.map(r=>`<tr><td>${esc(r.name)}</td><td>${r.q}</td><td>${money(r.r)}</td></tr>`))}${box('By cashier',U.map(r=>`<tr><td>${esc(r.u)}</td><td>${r.n}</td><td>${money(r.t)}</td></tr>`))}</div>
 <div class="card"><b>Export CSV</b> <small style="color:var(--mute)">(opens in Excel · saved to Documents\\UniversalPOS-Exports)</small><div class="row" style="justify-content:flex-start"><button class="btn" onclick="expSales()">Sales (date range)</button><button class="btn" onclick="expDaily()">Daily summary</button><button class="btn" onclick="expItems()">${P().item}s</button><button class="btn" onclick="expCust()">${P().cust}s</button></div></div>`;
};

// ---------- users ----------
views.users=async()=>{
 const r=await q('SELECT id,name,role FROM users ORDER BY name');
 $('#main').innerHTML=`<div class="top"><h2>Users</h2><button class="btn pri" onclick="userForm(0)">+ Add user</button></div><table><tr><th>Name</th><th>Role</th><th></th></tr>${r.map(u=>`<tr><td>${esc(u.name)}</td><td>${u.role}</td><td><button class="btn" onclick="userForm(${u.id})">Edit</button> ${u.id!==USER.id?`<button class="btn bad" onclick="delUser(${u.id})">Delete</button>`:''}</td></tr>`).join('')}</table><p style="color:var(--mute);margin-top:10px">Cashier: sell, tables, sales. Manager: + items, reports, refunds. Admin: + users, settings.</p>`;
};
async function userForm(id){
 const u=id?(await q('SELECT id,name,role FROM users WHERE id=?',[id]))[0]:{name:'',role:'cashier'};
 modal(`<h3>${id?'Edit':'Add'} user</h3><div class="form">${field('name','Name',u.name)}<label>Role<select id="f_role">${['cashier','manager','admin'].map(r=>`<option ${r===u.role?'selected':''}>${r}</option>`).join('')}</select></label>${field('pin',id?'New PIN (blank = keep)':'PIN (4+ digits)','','password','inputmode="numeric"')}<div class="row"><button class="btn" onclick="closeM()">Cancel</button><button class="btn pri" onclick="saveUser(${id})">Save</button></div></div>`);
}
async function saveUser(id){
 const n=val('name'),r=val('role'),p=val('pin');
 if(!n)return alert('Name is required');
 if((!id||p)&&!/^\d{4,}$/.test(p))return alert('PIN must be at least 4 digits');
 if(id&&r!=='admin'){const [a]=await q("SELECT COUNT(*) n FROM users WHERE role='admin' AND id<>?",[id]);if(!a.n)return alert('Keep at least one admin')}
 try{
  if(id){await x('UPDATE users SET name=?,role=? WHERE id=?',[n,r,id]);if(p)await x('UPDATE users SET pin=? WHERE id=?',[await hash(p),id])}
  else await x('INSERT INTO users(name,role,pin) VALUES(?,?,?)',[n,r,await hash(p)]);
 }catch(e){return err(e)}
 closeM();render();
}
async function delUser(id){if(confirm('Delete this user?')){await x('DELETE FROM users WHERE id=?',[id]);render()}}

boot().catch(e=>showFatal('Startup failed: '+(e&&e.message||e)));
