const {invoke}=window.__TAURI__.core;
const q=(sql,p=[])=>invoke('db_query',{sql,params:p});
const x=(sql,p=[])=>invoke('db_exec',{sql,params:p});
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ===== EDIT HERE: business presets (labels + starter categories) =====
const PRESETS={
 restaurant:{label:'Restaurant',item:'Menu item',cust:'Customer',ref:'Table no.',track:1,cats:['Starters','Mains','Drinks','Desserts']},
 clothing:{label:'Clothing store',item:'Product',cust:'Customer',ref:'Size',track:1,cats:['Men','Women','Kids','Accessories']},
 shoes:{label:'Shoe store',item:'Product',cust:'Customer',ref:'Size',track:1,cats:['Men','Women','Kids','Sports']},
 hospital:{label:'Hospital / Clinic',item:'Service / Medicine',cust:'Patient',ref:'Doctor',track:0,cats:['Consultation','Lab','Pharmacy','Procedures']},
 hardware:{label:'Hardware store',item:'Product',cust:'Customer',ref:'Job / Note',track:1,cats:['Tools','Plumbing','Electrical','Paint']},
 school:{label:'School administration',item:'Fee / Item',cust:'Student',ref:'Class',track:0,cats:['Tuition','Transport','Books','Uniform']}
};
let S={},cart=[],view='sell',F={cat:'',s:''},ITEMS=[],disc=0;
const P=()=>PRESETS[S.type]||PRESETS.restaurant;
const money=n=>(S.currency||'$')+(+n||0).toFixed(2);
const when=d=>new Date(d).toLocaleString();
async function loadS(){S={name:'My Shop',address:'',currency:'$',tax:'0',footer:'Thank you!',...Object.fromEntries((await q('SELECT key,value FROM settings')).map(r=>[r.key,r.value]))}}
const setS=(k,v)=>{S[k]=v;return x('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[k,v])};
const modal=h=>$('#modal').innerHTML=`<div class="back"><div class="box">${h}</div></div>`;
const closeM=()=>$('#modal').innerHTML='';
const field=(id,l,v='',t='text',extra='')=>`<label>${l}<input id="f_${id}" type="${t}" value="${esc(v)}" ${extra}></label>`;
const val=id=>$('#f_'+id).value.trim();
const err=e=>alert('Error: '+e);

function nav(v){view=v;render()}
async function render(){
 const items=[['sell','Sell'],['items',P().item+'s'],['customers',P().cust+'s'],['sales','Sales'],['settings','Settings']];
 $('#nav').innerHTML=`<h1>🧾 ${esc(S.name)}</h1>`+items.map(([k,l])=>`<button class="${k===view?'on':''}" onclick="nav('${k}')">${l}</button>`).join('');
 await views[view]();
}

// ===== SELL =====
const calc=()=>{const sub=cart.reduce((a,l)=>a+l.price*l.qty,0),d=Math.min(+disc||0,sub),tax=(sub-d)*(+S.tax||0)/100;return{sub,d,tax,total:sub-d+tax}};
function add(id){const it=ITEMS.find(i=>i.id===id),l=cart.find(c=>c.id===id);l?l.qty++:cart.push({id,name:it.name,price:it.price,qty:1,track:it.track});drawCart()}
function qty(i,d){cart[i].qty+=d;if(cart[i].qty<=0)cart.splice(i,1);drawCart()}
function drawGrid(){
 const cats=[...new Set(ITEMS.map(i=>i.category).filter(Boolean))];
 $('#chips').innerHTML=['',...cats].map(c=>`<span class="chip ${F.cat===c?'on':''}" onclick="F.cat='${esc(c)}';drawGrid()">${c||'All'}</span>`).join('');
 const s=F.s.toLowerCase(),list=ITEMS.filter(i=>(!F.cat||i.category===F.cat)&&(!s||i.name.toLowerCase().includes(s)||(i.barcode||'').includes(s)));
 $('#grid').innerHTML=list.map(i=>`<div class="tile" onclick="add(${i.id})"><b>${esc(i.name)}</b><div><span class="p">${money(i.price)}</span>${i.track?` <small>· ${i.stock} left</small>`:''}</div></div>`).join('')||`<div class="empty">No ${P().item.toLowerCase()}s yet. Add some under "${P().item}s".</div>`;
}
function drawCart(){
 $('#lines').innerHTML=cart.map((l,i)=>`<div class="line"><div class="n">${esc(l.name)}<br><small>${money(l.price)}</small></div><div class="q"><button onclick="qty(${i},-1)">−</button><b>${l.qty}</b><button onclick="qty(${i},1)">+</button></div><b>${money(l.price*l.qty)}</b></div>`).join('')||'<div class="empty">Cart is empty</div>';
 const c=calc();
 $('#tot').innerHTML=`<div class="tr"><span>Subtotal</span><span>${money(c.sub)}</span></div><div class="tr"><span>Discount</span><input type="number" min="0" value="${disc||''}" onchange="disc=+this.value;drawCart()"></div><div class="tr"><span>Tax (${S.tax}%)</span><span>${money(c.tax)}</span></div><div class="tr total"><span>Total</span><span>${money(c.total)}</span></div><div class="pay"><button class="btn pri" onclick="pay('Cash')">Cash</button><button class="btn pri" onclick="pay('Card')">Card</button><button class="btn pri" onclick="pay('Other')">Other</button></div><button class="btn bad" style="width:100%;margin-top:6px" onclick="cart=[];disc=0;drawCart()">Clear</button>`;
}
async function pay(method){
 if(!cart.length)return;
 const c=calc(),id=crypto.randomUUID(),created=new Date().toISOString(),sel=$('#cust'),cid=sel.value?+sel.value:null,cname=cid?sel.selectedOptions[0].text:'Walk-in',ref=$('#ref').value.trim();
 const st=[['INSERT INTO sales(id,created,customer_id,customer,ref,subtotal,discount,tax,total,method) VALUES(?,?,?,?,?,?,?,?,?,?)',[id,created,cid,cname,ref,c.sub,c.d,c.tax,c.total,method]]];
 cart.forEach(l=>{st.push(['INSERT INTO sale_items(sale_id,item_id,name,qty,price) VALUES(?,?,?,?,?)',[id,l.id,l.name,l.qty,l.price]]);if(l.track)st.push(['UPDATE items SET stock=stock-? WHERE id=?',[l.qty,l.id]])});
 try{await invoke('db_batch',{stmts:st})}catch(e){return err(e)}
 const r={id,created,customer:cname,ref,method,...c,lines:cart.map(l=>({name:l.name,qty:l.qty,price:l.price}))};
 cart=[];disc=0;
 modal(`<h3>✅ Sale complete</h3><p class="total">${money(r.total)}</p><p style="color:var(--mute)">${method}</p><div class="row"><button class="btn" onclick="closeM();render()">New sale</button><button class="btn pri" onclick='closeM();printR(${JSON.stringify(r)});render()'>Print receipt</button></div>`);
}
function printR(r){
 $('#receipt').innerHTML=`<div style="text-align:center"><b>${esc(S.name)}</b><br>${esc(S.address)}</div><hr>${when(r.created)}<br>${r.customer!=='Walk-in'?esc(r.customer)+'<br>':''}${r.ref?esc(P().ref)+': '+esc(r.ref)+'<br>':''}<hr>${r.lines.map(l=>`<div class="tr"><span>${l.qty} x ${esc(l.name)}</span><span>${money(l.qty*l.price)}</span></div>`).join('')}<hr><div class="tr"><span>Subtotal</span><span>${money(r.sub)}</span></div>${r.d?`<div class="tr"><span>Discount</span><span>-${money(r.d)}</span></div>`:''}<div class="tr"><span>Tax</span><span>${money(r.tax)}</span></div><div class="tr"><b>TOTAL (${r.method})</b><b>${money(r.total)}</b></div><hr><div style="text-align:center">${esc(S.footer)}</div>`;
 setTimeout(()=>window.print(),50);
}

const views={
async sell(){
 ITEMS=await q('SELECT * FROM items WHERE active=1 ORDER BY name');
 const cu=await q('SELECT id,name FROM customers ORDER BY name');
 $('#main').innerHTML=`<div class="sell"><section><input id="srch" placeholder="Search or scan barcode…" autofocus><div id="chips" class="chips"></div><div id="grid" class="grid"></div></section><aside class="cart"><select id="cust"><option value="">Walk-in</option>${cu.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><input id="ref" placeholder="${P().ref} (optional)"><div id="lines" class="lines"></div><div id="tot"></div></aside></div>`;
 const s=$('#srch');s.value=F.s;
 s.oninput=e=>{F.s=e.target.value;drawGrid()};
 s.onkeydown=e=>{if(e.key==='Enter'){const b=ITEMS.find(i=>i.barcode&&i.barcode===s.value.trim());if(b){add(b.id);s.value='';F.s='';drawGrid()}}};
 drawGrid();drawCart();
},
async items(){
 const r=await q('SELECT * FROM items WHERE active=1 ORDER BY category,name');
 $('#main').innerHTML=`<div class="top"><h2>${P().item}s</h2><button class="btn pri" onclick="itemForm(0)">+ Add</button></div><table><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th></th></tr>${r.map(i=>`<tr><td>${esc(i.name)}</td><td>${esc(i.category)}</td><td>${money(i.price)}</td><td class="${i.track&&i.stock<=5?'low':''}">${i.track?i.stock:'—'}</td><td><button class="btn" onclick="itemForm(${i.id})">Edit</button> <button class="btn bad" onclick="delItem(${i.id})">Delete</button></td></tr>`).join('')||`<tr><td colspan=5 class="empty">Nothing here yet</td></tr>`}</table>`;
},
async customers(){
 const r=await q('SELECT * FROM customers ORDER BY name');
 $('#main').innerHTML=`<div class="top"><h2>${P().cust}s</h2><button class="btn pri" onclick="custForm(0)">+ Add</button></div><table><tr><th>Name</th><th>Phone</th><th>ID / Note</th><th></th></tr>${r.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${esc(c.ref)}</td><td><button class="btn" onclick="custForm(${c.id})">Edit</button> <button class="btn bad" onclick="delCust(${c.id})">Delete</button></td></tr>`).join('')||`<tr><td colspan=4 class="empty">Nothing here yet</td></tr>`}</table>`;
},
async sales(){
 const [t]=await q("SELECT COALESCE(SUM(total),0) s,COUNT(*) n FROM sales WHERE date(created,'localtime')=date('now','localtime')");
 const [m]=await q("SELECT COALESCE(SUM(total),0) s FROM sales WHERE strftime('%Y-%m',created,'localtime')=strftime('%Y-%m','now','localtime')");
 const [l]=await q('SELECT COUNT(*) n FROM items WHERE active=1 AND track=1 AND stock<=5');
 const r=await q('SELECT * FROM sales ORDER BY created DESC LIMIT 200');
 $('#main').innerHTML=`<h2>Sales</h2><div class="stats"><div class="card stat"><small>Today</small><b>${money(t.s)}</b></div><div class="card stat"><small>Orders today</small><b>${t.n}</b></div><div class="card stat"><small>This month</small><b>${money(m.s)}</b></div><div class="card stat"><small>Low stock</small><b class="${l.n?'low':''}">${l.n}</b></div></div><table><tr><th>Date</th><th>${P().cust}</th><th>Method</th><th>Total</th></tr>${r.map(s=>`<tr class="click" onclick="reprint('${s.id}')"><td>${when(s.created)}</td><td>${esc(s.customer)}</td><td>${s.method}</td><td>${money(s.total)}</td></tr>`).join('')||`<tr><td colspan=4 class="empty">No sales yet</td></tr>`}</table>`;
},
async settings(){
 $('#main').innerHTML=`<h2>Settings</h2><div class="card form" style="max-width:520px"><label>Business type<select id="f_type">${Object.entries(PRESETS).map(([k,p])=>`<option value="${k}" ${k===(S.type||'restaurant')?'selected':''}>${p.label}</option>`).join('')}</select></label>${field('name','Business name',S.name)}${field('address','Address / phone',S.address)}${field('currency','Currency symbol',S.currency)}${field('tax','Tax %',S.tax,'number','step="0.01"')}${field('footer','Receipt footer',S.footer)}<div class="row"><button class="btn" onclick="backup()">Backup database</button><button class="btn pri" onclick="saveSettings()">Save</button></div></div>`;
}};

// ===== forms =====
async function itemForm(id){
 const it=id?(await q('SELECT * FROM items WHERE id=?',[id]))[0]:{name:'',category:'',price:'',cost:'',stock:0,track:P().track,barcode:''};
 modal(`<h3>${id?'Edit':'Add'} ${P().item}</h3><div class="form">${field('name','Name',it.name)}<label>Category<input id="f_category" list="cl" value="${esc(it.category)}"><datalist id="cl">${P().cats.map(c=>`<option>${c}</option>`).join('')}</datalist></label>${field('price','Price',it.price,'number','step="0.01"')}${field('cost','Cost (optional)',it.cost,'number','step="0.01"')}${field('stock','Stock',it.stock,'number','step="any"')}<label style="display:flex;gap:8px;align-items:center;flex-direction:row"><input id="f_track" type="checkbox" style="width:auto" ${it.track?'checked':''}> Track stock</label>${field('barcode','Barcode (optional)',it.barcode)}<div class="row"><button class="btn" onclick="closeM()">Cancel</button><button class="btn pri" onclick="saveItem(${id})">Save</button></div></div>`);
}
async function saveItem(id){
 const v=[val('name'),val('category'),+val('price')||0,+val('cost')||0,+val('stock')||0,$('#f_track').checked?1:0,val('barcode')];
 if(!v[0])return alert('Name is required');
 try{id?await x('UPDATE items SET name=?,category=?,price=?,cost=?,stock=?,track=?,barcode=? WHERE id=?',[...v,id]):await x('INSERT INTO items(name,category,price,cost,stock,track,barcode) VALUES(?,?,?,?,?,?,?)',v)}catch(e){return err(e)}
 closeM();render();
}
async function delItem(id){if(confirm('Delete this item? Past sales are kept.')){await x('UPDATE items SET active=0 WHERE id=?',[id]);render()}}
async function custForm(id){
 const c=id?(await q('SELECT * FROM customers WHERE id=?',[id]))[0]:{name:'',phone:'',ref:''};
 modal(`<h3>${id?'Edit':'Add'} ${P().cust}</h3><div class="form">${field('name','Name',c.name)}${field('phone','Phone',c.phone)}${field('ref','ID / Note',c.ref)}<div class="row"><button class="btn" onclick="closeM()">Cancel</button><button class="btn pri" onclick="saveCust(${id})">Save</button></div></div>`);
}
async function saveCust(id){
 const v=[val('name'),val('phone'),val('ref')];if(!v[0])return alert('Name is required');
 id?await x('UPDATE customers SET name=?,phone=?,ref=? WHERE id=?',[...v,id]):await x('INSERT INTO customers(name,phone,ref) VALUES(?,?,?)',v);
 closeM();render();
}
async function delCust(id){if(confirm('Delete?')){await x('DELETE FROM customers WHERE id=?',[id]);render()}}
async function reprint(id){
 const [s]=await q('SELECT * FROM sales WHERE id=?',[id]),l=await q('SELECT name,qty,price FROM sale_items WHERE sale_id=?',[id]);
 printR({...s,sub:s.subtotal,d:s.discount,lines:l});
}
async function saveSettings(){
 for(const k of ['type','name','address','currency','tax','footer'])await setS(k,val(k));
 render();
}
async function backup(){try{alert('Backup saved to:\n'+await invoke('db_backup'))}catch(e){err(e)}}

