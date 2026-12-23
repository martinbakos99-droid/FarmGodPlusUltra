/*
 * Resource Manager V2.2 – Divoké kmene (SK)
 * Modernizácia skriptu „Resource sender for flag boost minting“
 * Pôvodný autor: Sophie „Shinko to Kuma“
 * Nové rozhranie, globálna distribúcia, cieľ mincí a uložený postup.
 *
 * Použitie: otvor hru, vlož celý obsah do konzoly prehliadača (F12).
 * Jednotlivé transporty, dávka alebo intervalový režim na otvorenej stránke.
 * Dávka čaká na potvrdenie servera, pri chybe sa zastaví. Automatické razenie sa nevykonáva.
 */
(function () {
  'use strict';

  const BASE = [28000, 30000, 25000];
  const NAMES = ['Drevo', 'Hlina', 'Železo'];
  const ZERO = () => [0, 0, 0];
  const sum = a => a.reduce((s, x) => s + x, 0);
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const deficit = (n, costs, stock) => costs.map((x, i) => Math.max(0, n * x - stock[i]));
  const int = (v, max = 1e12) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const costsFor = d => BASE.map(x => Math.ceil(x * (10000 - Math.round(Math.min(99, Math.max(0, Number(d) || 0)) * 100)) / 10000));
  const covered = (a, c) => Math.max(0, Math.floor(Math.min(...a.map((x, i) => c[i] ? x / c[i] : Infinity))));
  const fmt = n => Number(n).toLocaleString('sk-SK', { maximumFractionDigits: 2 });
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dist = (a, b) => Math.hypot(...a.split('|').map((x, i) => Number(x) - Number(b.split('|')[i])));
  const coord = s => /^\d{3}\|\d{3}$/.test(String(s).trim()) ? String(s).trim() : '';
  const parseNum = s => {
    const m = String(s ?? '').trim().match(/^\d[\d.,\s\u00a0\u202f]*$/);
    return m ? Number(m[0].replace(/\D/g, '')) : NaN;
  };
  const pair = s => {
    const m = String(s ?? '').match(/(\d[\d.,\s\u00a0\u202f]*)\s*\/\s*(\d[\d.,\s\u00a0\u202f]*)/);
    return m ? [parseNum(m[1]), parseNum(m[2])] : null;
  };

  // Dinic: zdroj -> dediny (kapacita obchodníkov) -> 3 suroviny -> cieľ.
  // Celé jednotky surovín, žiadne prekročenie kapacity ani dostupnosti.
  class Flow {
    constructor(n) { this.g = Array.from({length:n}, () => []); }
    edge(a, b, cap) {
      const e = {to:b, rev:this.g[b].length, cap, initial:cap};
      const r = {to:a, rev:this.g[a].length, cap:0, initial:0};
      this.g[a].push(e); this.g[b].push(r); return e;
    }
    run(s, t) {
      let total = 0;
      for (;;) {
        const d = Array(this.g.length).fill(-1), q = [s]; d[s] = 0;
        for (let k=0; k<q.length; k++) for (const e of this.g[q[k]]) {
          if (e.cap > 0 && d[e.to] < 0) { d[e.to] = d[q[k]]+1; q.push(e.to); }
        }
        if (d[t] < 0) return total;
        const it = Array(this.g.length).fill(0);
        const dfs = (v, f) => {
          if (v === t) return f;
          for (; it[v] < this.g[v].length; it[v]++) {
            const e = this.g[v][it[v]];
            if (e.cap <= 0 || d[e.to] !== d[v]+1) continue;
            const got = dfs(e.to, Math.min(f, e.cap));
            if (got) { e.cap -= got; this.g[e.to][e.rev].cap += got; return got; }
          }
          return 0;
        };
        let f;
        while ((f = dfs(s, Number.MAX_SAFE_INTEGER))) total += f;
      }
    }
  }
  function allocate(sources, demand, extend = null) {
    const n = sources.length, source=0, resource=n+1, sink=n+4;
    const flow = new Flow(n+5);
    const links = sources.map((v, i) => {
      flow.edge(source, i+1, v.cap);
      return v.available.map((x,j) => flow.edge(i+1, resource+j, Math.min(v.cap, x)));
    });
    const tail = demand.map((x,j) => flow.edge(resource+j, sink, x));
    const first = flow.run(source, sink);
    const fits = first === sum(demand);
    if (extend && fits) {
      tail.forEach((e,j) => { const extra=Math.max(0,extend[j]-demand[j]); e.cap+=extra; e.initial+=extra; });
      flow.run(source, sink);
    }
    const rows = sources.map((v,i) => ({...v, amounts:links[i].map(e=>e.initial-e.cap)}))
      .filter(v=>sum(v.amounts)>0);
    return {fits, rows, totals:rows.reduce((a,v)=>add(a,v.amounts), ZERO())};
  }
  function optimize(sources, costs, stock, goal = null, fillRemaining = false) {
    const available = sources.reduce((a,v)=>add(a,v.available.map(x=>Math.min(x,v.cap))), stock.slice());
    const starting = covered(stock,costs);
    const max = covered(available,costs);
    let lo = Math.min(starting, goal ?? starting), hi = Math.max(lo, Math.min(max, goal ?? max));
    while (lo < hi) {
      const mid = Math.floor((lo + hi + 1)/2);
      if (allocate(sources, deficit(mid,costs,stock)).fits) lo=mid;
      else hi=mid-1;
    }
    return {...allocate(sources,deficit(lo,costs,stock),fillRemaining && goal!==null ? deficit(goal,costs,stock) : null),coins:lo};
  }
  function estimate(missing, batch) {
    if (!sum(missing)) return 0;
    if (missing.some((n,i)=>n>0 && batch[i]<=0)) return null;
    return Math.max(...missing.map((x,i)=>x ? Math.ceil(x/batch[i]) : 0));
  }
  function parseInterval(value) {
    const m=String(value??'').trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)\s*(m|min|h|hod)?$/);
    if(!m)return null;
    const minutes=Number(m[1].replace(',','.'))*(m[2]==='h'||m[2]==='hod'?60:1);
    if(!Number.isFinite(minutes)||minutes<1||minutes>1440)return null;
    return Math.round(minutes*60000);
  }
  // Samotné výpočty sa dajú testovať v Node.js, bez hry.
  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') {
    module.exports = {allocate,optimize,estimate,costsFor,covered,deficit,parseNum,pair,dist,parseInterval}; return;
  }

  if (typeof game_data === 'undefined' || typeof window.jQuery === 'undefined' || typeof TribalWars === 'undefined') {
    alert('Resource Manager V2 spusti priamo v hre Divoké kmene.'); return;
  }
  if (document.getElementById('rmv2')) { document.getElementById('rmv2').scrollIntoView(); return; }
  const $ = window.jQuery;
  const key = 'ResourceManagerV2:2:' + location.hostname + ':' + (game_data.world || '') + ':' + game_data.player.id;
  const defaultSettings = () => ({reserve:15, merchantReserve:0, carry:1000, range:0, min:0, filter:'', sort:'distance', minutes:10, mode:'goal', ratios:[28,30,25],interval:'30m'});
  const newCampaign = () => ({goal:2000, discount:0, initial:ZERO(), sent:ZERO(), minted:0, round:ZERO(), rounds:[], log:[], pending:null, excluded:[]});
  let state={active:'', settings:defaultSettings(), campaigns:{}, revisions:0};
  let storageProblem='', savedRaw=null;
  try {
    savedRaw=localStorage.getItem(key);
    if (savedRaw) {
      const old=JSON.parse(savedRaw);
      if (!old || typeof old.campaigns!=='object' || old.campaigns===null) throw Error('Neplatné uložené údaje');
      state={...state,...old,settings:{...defaultSettings(),...old.settings}};
    }
  } catch(e) { storageProblem='LocalStorage: '+e.message+' — odosielanie je zablokované, aby sa nestratil postup.'; }
  function save() {
    try {
      if (storageProblem) throw Error(storageProblem);
      if (localStorage.getItem(key)!==savedRaw) throw Error('Údaje zmenila iná karta. Obnov stránku.');
      state.revisions=(state.revisions||0)+1;
      const next=JSON.stringify(state);
      localStorage.setItem(key,next); savedRaw=next;
      return true;
    } catch(e) {
      storageProblem=e.message;
      message('Ukladanie zlyhalo: '+storageProblem+' Transporty sú zablokované.', 'error');
      return false;
    }
  }
  const campaign = () => state.campaigns[state.active] || null;
  let villages=[], target=null, plan=[], loadedAt=0, busy=false, loading=false, notice='', noticeType='', tab='plan', overviewWarnings=0, plannedConfig=null;
  let generation=0, batch=null, autoRun=null;

  const style = document.createElement('style');
  style.id='rmv2-style';
  style.textContent=`
#rmv2{--bg:#111820;--panel:#1b2633;--line:#344456;--text:#e5edf6;--muted:#9daec0;--accent:#50d1a5;--gold:#ffcf77;box-sizing:border-box;font:13px/1.5 system-ui,Segoe UI,sans-serif;color:var(--text);background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:18px;margin:12px 0;max-width:1450px;min-width:0;text-align:left;}
#rmv2 *{box-sizing:border-box} #rmv2 h2,#rmv2 h3,#rmv2 p{margin:0;color:var(--text)} #rmv2 h2{font-size:23px;font-weight:750;letter-spacing:-.6px} #rmv2 h3{font-size:15px;margin-bottom:8px} #rmv2 .rm-muted{color:var(--muted);font-size:12px} #rmv2 .rm-head,#rmv2 .rm-line{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
#rmv2 .rm-tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin:15px 0;padding-bottom:8px;flex-wrap:wrap} #rmv2 .rm-tabs button{background:transparent;color:var(--muted)} #rmv2 .rm-tabs button.active{background:#263948;color:var(--accent)}
#rmv2 button,#rmv2 select,#rmv2 input{font:inherit;border:1px solid var(--line);border-radius:7px;background:#111b26;color:var(--text);padding:8px 10px;box-shadow:none;text-shadow:none;margin:0;min-height:34px}
#rmv2 input[type=checkbox]{accent-color:#50d1a5;min-height:0;vertical-align:middle} #rmv2 button{cursor:pointer;font-weight:650;white-space:nowrap} #rmv2 button:hover:not(:disabled){filter:brightness(1.22)} #rmv2 button:disabled{opacity:.42;cursor:not-allowed} #rmv2 button.rm-primary{background:var(--accent);border-color:var(--accent);color:#08241b} #rmv2 button.rm-danger{color:#ff9b9b}
#rmv2 .rm-panel{background:var(--panel);border:1px solid var(--line);border-radius:11px;padding:14px;margin-bottom:12px}
#rmv2 .rm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;align-items:end} #rmv2 label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);min-width:0} #rmv2 label input,#rmv2 label select{width:100%;min-width:0}
#rmv2 .rm-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(138px,1fr));gap:9px;margin:12px 0} #rmv2 .rm-metric{background:var(--panel);border:1px solid var(--line);padding:12px;border-radius:10px;min-width:0} #rmv2 .rm-metric b{font-size:21px;display:block;font-variant-numeric:tabular-nums;overflow-wrap:anywhere} #rmv2 .rm-gold{color:var(--gold)} #rmv2 .rm-green{color:var(--accent)}
#rmv2 .rm-progress{height:10px;background:#0d141b;border:1px solid var(--line);border-radius:99px;overflow:hidden;margin:10px 0} #rmv2 .rm-progress i{height:100%;display:block;background:linear-gradient(90deg,#35ad87,#76ebbe);border-radius:99px}
#rmv2 .rm-scroll{overflow:auto;max-height:620px;border:1px solid var(--line);border-radius:9px;margin:8px 0} #rmv2 table{width:100%;border-collapse:collapse;min-width:620px;background:var(--panel);color:var(--text);font:inherit} #rmv2 th,#rmv2 td{padding:9px 10px;border-bottom:1px solid var(--line);text-align:right;background:transparent;color:var(--text);white-space:nowrap} #rmv2 th{background:#222f3d;position:sticky;top:0;z-index:1;font-size:11px;color:var(--muted)} #rmv2 th:first-child,#rmv2 td:first-child,#rmv2 .left{text-align:left} #rmv2 tr:nth-child(even) td{background:#17222d} #rmv2 tr:hover td{background:#253747} #rmv2 a{color:#80d9ff;text-decoration:none}
#rmv2 .rm-note{padding:9px 12px;border:1px solid var(--line);border-radius:8px;margin:10px 0;background:#192b39;overflow-wrap:anywhere} #rmv2 .rm-note.error{border-color:#a34d4d;color:#ffacac;background:#382326} #rmv2 .rm-note.success{color:var(--accent);border-color:#367a65} #rmv2 .rm-note.warn{color:#ffd590;border-color:#96733d}
#rmv2 .rm-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center} #rmv2 .rm-compact{width:auto;min-width:70px} #rmv2 .rm-right{text-align:right} #rmv2 .rm-res0{color:#e3ba86} #rmv2 .rm-res1{color:#f4a489} #rmv2 .rm-res2{color:#b6c8dc} #rmv2 .rm-small{font-size:11px} #rmv2 .rm-space{margin-top:10px}
#rmv2{padding:12px} #rmv2 h2{font-size:20px} #rmv2 .rm-panel{padding:10px;margin-bottom:8px} #rmv2 .rm-tabs{margin:9px 0;padding-bottom:5px} #rmv2 .rm-metrics{margin:8px 0;gap:6px;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))} #rmv2 .rm-metric{padding:8px 10px} #rmv2 .rm-metric b{font-size:18px} #rmv2 .rm-grid{gap:7px;grid-template-columns:repeat(auto-fit,minmax(106px,1fr))} #rmv2 th,#rmv2 td{padding:6px 8px} #rmv2 .rm-progress{margin:7px 0} #rmv2 .rm-note{margin:6px 0;padding:6px 10px} #rmv2 .rm-target{display:flex;gap:8px;align-items:end;flex-wrap:wrap} #rmv2 .rm-target label{flex:1;min-width:125px;max-width:240px} #rmv2 .rm-dash{display:grid;grid-template-columns:minmax(0,1.3fr) repeat(3,minmax(0,1fr));gap:8px;align-items:center} #rmv2 .rm-dash>div{min-width:0} #rmv2 .rm-value{display:block;font-size:19px;font-weight:750;font-variant-numeric:tabular-nums;overflow-wrap:anywhere} #rmv2 .rm-dash .rm-muted{font-size:11px} #rmv2 .rm-dash>div:not(:first-child){border-left:1px solid var(--line);padding-left:12px} #rmv2 .rm-dash>div:first-child{padding-right:7px} #rmv2 .rm-sendbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap} #rmv2 .rm-sendbar .rm-primary{font-size:14px} #rmv2 .rm-batch{color:var(--accent);font-weight:700} #rmv2 button.rm-stop{background:#71363c;color:#fff;border-color:#a2575c} #rmv2 summary{cursor:pointer;color:var(--muted);font-size:12px} #rmv2 .rm-compact-note{display:flex;gap:12px;flex-wrap:wrap;align-items:center;color:var(--muted);font-size:12px} #rmv2 .rm-scroll{max-height:520px} #rmv2 .rm-target select,#rmv2 .rm-target input{min-height:32px}
@media(max-width:650px){#rmv2 .rm-dash{grid-template-columns:repeat(2,minmax(0,1fr))}#rmv2 .rm-dash>div:not(:first-child){padding-left:5px;border:0}} 
#rmv2 .rm-head{margin-bottom:7px;gap:8px} #rmv2 .rm-tabs{border-bottom:0;margin:0;padding:0;gap:3px} #rmv2 .rm-tabs button{font-size:12px;padding:5px 8px;min-height:28px} #rmv2 .rm-panel{padding:8px;margin-bottom:7px} #rmv2 .rm-grid{grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:7px} #rmv2 .rm-control{display:flex;align-items:end;gap:7px;flex-wrap:wrap} #rmv2 .rm-control label{flex:1 1 77px;max-width:130px} #rmv2 .rm-control label:first-child{min-width:125px;max-width:190px;flex:1.5 1 150px} #rmv2 .rm-control .rm-target-field{display:flex;gap:3px} #rmv2 .rm-control .rm-target-field select{min-width:0;flex:1} #rmv2 .rm-control .rm-target-field button{padding:5px 9px} #rmv2 button,#rmv2 select,#rmv2 input{min-height:31px;padding:6px 8px} #rmv2 .rm-brief{display:flex;align-items:center;justify-content:space-between;gap:7px 14px;flex-wrap:wrap} #rmv2 .rm-brief strong{color:var(--text);font-size:15px} #rmv2 .rm-brief .rm-gold{color:var(--gold);font-size:17px} #rmv2 .rm-brief .rm-muted{font-size:11px} #rmv2 .rm-brief>div{display:flex;flex-direction:column} #rmv2 .rm-progress{height:6px;margin:6px 0 0} #rmv2 .rm-auto{color:var(--accent);font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap} #rmv2 .rm-line h3{margin:0} #rmv2 .rm-scroll{margin:6px 0} #rmv2 .rm-control .rm-interval{max-width:88px} #rmv2 .rm-actions{gap:5px}
@media(max-width:650px){#rmv2{padding:10px}#rmv2 .rm-grid{grid-template-columns:repeat(auto-fit,minmax(115px,1fr))}#rmv2 .rm-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}#rmv2 h2{font-size:20px}}
`;
  document.head.appendChild(style);
  const root=document.createElement('section'); root.id='rmv2';
  (document.querySelector('#content_value') || document.querySelector('#contentContainer') || document.querySelector('#mobileHeader') || document.body).prepend(root);
  function message(t,type='') { notice=t; noticeType=type; const el=root.querySelector('#rm-msg'); if(el){el.textContent=t;el.className='rm-note '+type;el.hidden=!t;} }
  const transportLocked=()=>busy||loading||!!storageProblem||Object.values(state.campaigns).some(c=>c.pending);
  const isLocked=()=>transportLocked()||!!batch||!!autoRun;
  const totals=()=>plan.reduce((a,v)=>add(a,v.amounts),ZERO());
  const credit=c=>add(c.initial,c.sent);
  const log=(c,msg,type='info',r=null)=>{
    c.log.unshift({at:new Date().toISOString(),msg,type,amounts:r});
    if(c.log.length>1500)c.log.length=1500;
  };
  function field(name,value,opts='') {return '<input id="rm-'+name+'" value="'+esc(value)+'" '+opts+'>'; }
  function num(name,value,min=0,max=1000000000,step=1){return field(name,value,'type="number" min="'+min+'" max="'+max+'" step="'+step+'"');}
  function label(name,html){return '<label>'+esc(name)+html+'</label>';}
  function select(name,value,options){return '<select id="rm-'+name+'">'+options.map(([v,t])=>'<option value="'+esc(v)+'" '+(String(v)===String(value)?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select>';}
  function metric(a,b,cls=''){return '<div class="rm-metric"><span class="rm-muted">'+esc(a)+'</span><b class="'+cls+'">'+esc(b)+'</b></div>';}
  function td(val,cls=''){return '<td class="'+cls+'">'+val+'</td>';}
  function button(action,label,cls='',disabled=false){return '<button type="button" data-action="'+action+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';}
  function resourceCells(a){return a.map((x,i)=>td(fmt(x),'rm-res'+i)).join('');}
  function timeFmt(m){if(!Number.isFinite(m))return '—'; m=Math.ceil(m); return Math.floor(m/60)+' h '+(m%60)+' m';}
  function timestamp(s){return new Date(s).toLocaleString('sk-SK');}
  function configFingerprint(){return JSON.stringify({active:state.active,settings:state.settings,c:campaign()&&{goal:campaign().goal,discount:campaign().discount,initial:campaign().initial,excluded:campaign().excluded}});}
  function changed(){plan=[];plannedConfig=null;generation++;}
  function sortedPlan() {
    const s=state.settings;
    return plan.slice().sort((a,b)=>s.sort==='volume'?sum(b.amounts)-sum(a.amounts):s.sort==='coord'?a.coord.localeCompare(b.coord):a.distance-b.distance);
  }
  const modeNames=[['goal','Cieľ mincí'],['coins','Maximum mincí'],['max','Maximum surovín'],['equal','Rovnomerne'],['wood','Iba drevo'],['clay','Iba hlina'],['iron','Iba železo'],['custom','Vlastný pomer']];
  function render() {
    const c=campaign(), s=state.settings, lock=isLocked();

    const pending=Object.entries(state.campaigns).find(([,v])=>v.pending);
    root.innerHTML=`
      <div class="rm-head"><h2>Resource Manager <span class="rm-muted">2.2</span></h2>
        <div class="rm-tabs">${[['plan','Transporty'],['goal','Cieľ'],['history','História'],['settings','Nastavenia']].map(([v,t])=>'<button type="button" data-tab="'+v+'" class="'+(tab===v?'active':'')+'" '+(busy||loading||batch||autoRun?'disabled':'')+'>'+t+'</button>').join('')} ${button('close','×','',busy||loading||!!batch||!!autoRun)}</div>
      </div>
      <div id="rm-msg" class="rm-note ${noticeType}" ${notice?'':'hidden'}>${esc(notice)}</div>
      ${storageProblem?'<div class="rm-note error">'+esc(storageProblem)+'</div>':''}
      ${pending&&!busy?'<div class="rm-note warn"><b>Nepotvrdený transport • '+esc(pending[0])+'</b><p>'+esc(pending[1].pending.sourceCoord)+' → '+esc(pending[0])+' | '+fmt(sum(pending[1].pending.amounts))+' surovín. Over stav v trhovisku.</p><div class="rm-actions rm-space">'+button('resolveYes','Overil som – odoslané','rm-primary',busy||!!storageProblem||!!autoRun)+button('resolveNo','Overil som – neodoslané','',busy||!!storageProblem||!!autoRun)+'</div></div>':''}
      ${c?renderCampaign(c,s,lock):'<div class="rm-panel rm-target">'+label('Cieľová dedina',field('newTarget','','placeholder="500|500" maxlength="7"'))+button('addTarget','Pridať','rm-primary',lock)+'</div>'}
      <div class="rm-muted rm-small">Pôvodný skript: Sophie „Shinko to Kuma“</div>`;
    // Nastavenia sú uzamknuté počas intervalovej prevádzky a odosielania.
    for(const input of root.querySelectorAll('input,select')) if(lock) input.disabled=true;
    updateClock();
  }
  function renderCampaign(c,s,lock){
    const costs=costsFor(c.discount), current=credit(c), missing=deficit(c.goal,costs,current), coins=covered(current,costs), planned=totals(), projected=covered(add(current,planned),costs);
    const pc=Math.min(100,c.goal?coins/c.goal*100:100);
    const samples=c.rounds||[];
    const mean=samples.length?samples.reduce((a,x)=>add(a,x.amounts),ZERO()).map(x=>x/samples.length):ZERO();
    const roundAverage=samples.length?mean:add(c.round,planned);
    const left=estimate(missing,roundAverage);
    const savings=costs.reduce((a,x,i)=>a+BASE[i]-x,0);
    const remainingAfter=deficit(c.goal,costs,add(current,planned));
    const goalBox=`
      <div class="rm-panel">
        <div class="rm-brief">
          <div><span class="rm-muted">Pokryté mince</span><strong class="rm-gold">${fmt(Math.min(coins,c.goal))} / ${fmt(c.goal)} <span class="rm-muted">(${fmt(pc)} %)</span></strong></div>
          <div><span class="rm-muted">Chýba mincí</span><strong>${fmt(Math.max(0,c.goal-coins))}</strong></div>
          <div><span class="rm-muted">Chýba surovín</span><strong>${fmt(sum(missing))}</strong></div>
          <div><span class="rm-muted">Odhad otočiek</span><strong>${left===null?'—':'≈ '+fmt(left)}</strong></div>
          ${!batch&&!autoRun&&sum(c.round)?button('finishRound','Ukončiť otočku','',lock):''}
        </div>
        <div class="rm-progress"><i style="width:${pc}%"></i></div>
      </div>`;
    const detailBox=`
      <div class="rm-panel"><h3>Detail cieľa</h3>
        <div class="rm-scroll"><table><thead><tr><th>Prehľad</th>${NAMES.map(n=>'<th>'+n+'</th>').join('')}<th>Spolu</th></tr></thead><tbody>
          ${[['Cena 1 mince',costs],['Celý cieľ',costs.map(x=>x*c.goal)],['Počiatočné suroviny',c.initial],['Potvrdené transporty',c.sent],['Chýba do cieľa',missing],['Aktuálny plán',planned],['Chýba po pláne',remainingAfter]].map(([n,a])=>'<tr>'+td(esc(n),'left')+resourceCells(a)+td('<b>'+fmt(sum(a))+'</b>')+'</tr>').join('')}
        </tbody></table></div>
        <div class="rm-compact-note"><span>Úspora: <b>${fmt(savings*c.goal)}</b></span><span>Otvorená otočka: <b>${fmt(sum(c.round))}</b></span><span>Skutočne vyrazené: <b>${fmt(c.minted)}</b></span></div>
        <p class="rm-muted rm-space">Pokrytie = počiatočné + potvrdené odoslané suroviny, nie skutočne vyrazené mince. ${samples.length?'Odhad podľa priemeru ukončených otočiek.':'Odhad podľa aktuálneho plánu.'}</p>
      </div>`;
    if(tab==='goal') return goalBox+detailBox+`
      <div class="rm-panel"><h3>Nastavenie kampane</h3><div class="rm-grid">
        ${label('Cieľ mincí',num('goal',c.goal,1,10000000))}
        ${label('Zľava na mince (%)',num('discount',c.discount,0,99,.01))}
        ${label('Skutočne vyrazené (ručne)',num('minted',c.minted))}
        ${label('Počiatočné drevo',num('initial0',c.initial[0]))}
        ${label('Počiatočná hlina',num('initial1',c.initial[1]))}
        ${label('Počiatočné železo',num('initial2',c.initial[2]))}
      </div><p class="rm-muted rm-space">Počiatočné suroviny zadaj len raz pri začiatku kampane (prípadne započítaj iné prichádzajúce transporty). Nepripočítavaj sem aktuálny sklad po odoslaní evidovaných transportov. Pri zmene zľavy sa celé pokrytie spätne prepočíta podľa novej ceny; ručne evidovaný počet vyrazených mincí sa nemení.</p><div class="rm-actions rm-space">${button('saveGoal','Uložiť cieľ a zľavu','rm-primary',lock)} ${button('reset','Nová kampaň / vynulovať','rm-danger',lock)}</div></div>`;
    if(tab==='history')return `
      <div class="rm-panel"><div class="rm-line"><h3>História transportov</h3>${button('export','Export TXT','',false)}</div>
        <div class="rm-scroll"><table><thead><tr><th>Čas</th><th class="left">Udalosť</th><th>Drevo</th><th>Hlina</th><th>Železo</th></tr></thead><tbody>
        ${c.log.length?c.log.map(x=>'<tr>'+td(esc(timestamp(x.at)))+td(esc(x.msg),'left')+(x.amounts?resourceCells(x.amounts):'<td colspan="3">—</td>')+'</tr>').join(''):'<tr><td colspan="5" class="left">Zatiaľ bez záznamov.</td></tr>'}</tbody></table></div>
        <h3>Ukončené otočky</h3><div class="rm-scroll"><table><thead><tr><th>Otočka</th><th>Čas</th><th>Drevo</th><th>Hlina</th><th>Železo</th><th>Spolu</th></tr></thead><tbody>${samples.map((x,i)=>'<tr>'+td('#'+(i+1))+td(esc(timestamp(x.at)))+resourceCells(x.amounts)+td(fmt(sum(x.amounts)))+'</tr>').join('')||'<tr><td colspan="6" class="left">Žiadne ukončené otočky.</td></tr>'}</tbody></table></div>
      </div>`;
    if(tab==='settings')return `
      <div class="rm-panel"><h3>Transport a filtre</h3><div class="rm-grid">
        ${label('Režim',select('mode',s.mode,modeNames))}
        ${label('Zoradenie',select('sort',s.sort,[['distance','Najbližšie'],['volume','Najväčšie'],['coord','Súradnice']]))}
        ${label('Rezerva skladu (%)',num('reserve',s.reserve,0,100))}
        ${label('Ponechať obchodníkov',num('merchantReserve',s.merchantReserve,0,10000))}
        ${label('Kapacita obchodníka',num('carry',s.carry,1,100000))}
        ${label('Max. vzdialenosť (0 = všetky)',num('range',s.range,0,2000,.1))}
        ${label('Min. dostupný náklad dediny',num('min',s.min,0,100000000))}
        ${label('Minút na jedno pole – odhad',num('minutes',s.minutes,0,1000,.01))}
        ${label('Len vybrané súradnice (text)',field('filter',s.filter,'placeholder="499|500 501|502"'))}
        ${label('Vlastný pomer drevo',num('ratio0',s.ratios[0],0,100000))}
        ${label('Vlastný pomer hlina',num('ratio1',s.ratios[1],0,100000))}
        ${label('Vlastný pomer železo',num('ratio2',s.ratios[2],0,100000))}
      </div><div class="rm-actions rm-space">${button('saveSettings','Uložiť nastavenia','rm-primary',lock)} ${button('clearExcluded','Zrušiť vylúčenie dedín','',lock)} ${button('backup','Záloha JSON','',false)}</div>
      <p class="rm-muted rm-space">Nastavenia platia pre tento účet a svet. Minimum filtruje dediny podľa dostupného nákladu pred optimalizáciou. Čas doručenia je orientačný podľa nastavenej rýchlosti. Kapacitu obchodníka uprav podľa sveta. Plán nezohľadňuje voľné miesto v cieľovom sklade ani osobitné herné obmedzenia – skontroluj ich pred odoslaním.</p></div>`;
    const list=sortedPlan();
    return `
      <div class="rm-panel"><div class="rm-control">
        ${label('Cieľová dedina','<div class="rm-target-field">'+select('active',state.active,Object.keys(state.campaigns).map(x=>[x,x]))+button('newTargetPrompt','+','',lock)+'</div>')}
        ${label('Cieľ mincí',num('quickGoal',c.goal,1,10000000))}
        ${label('Zľava (%)',num('quickDiscount',c.discount,0,99,.01))}
        ${label('Rezerva (%)',num('quickReserve',s.reserve,0,100))}
        <label class="rm-interval">Interval${field('interval',s.interval,'placeholder="30m" maxlength="12"')}</label>
        ${autoRun?button('stopAuto',autoRun.stop?'Zastavujem…':'Zastaviť','rm-stop',autoRun.stop):button('startAuto','Spustiť','rm-primary',lock)}
        ${button('calculate',loading?'Načítavam…':'Vypočítať','',lock)}
      </div>
      ${autoRun?'<div class="rm-line rm-space"><span id="rm-auto-clock" class="rm-auto"></span><span class="rm-muted">Otočky v tomto spustení: '+autoRun.cycles+'</span></div>':''}
      ${s.mode!=='goal'?'<div class="rm-muted rm-space">Režim: '+esc(modeNames.find(x=>x[0]===s.mode)?.[1]||s.mode)+'</div>':''}
      </div>
      ${goalBox}
      <div class="rm-panel">
        <div class="rm-line"><div><h3>Transporty (${list.length})</h3><span class="rm-muted">${fmt(sum(planned))} surovín ${loadedAt?' · '+villages.length+' dedín':''}</span></div>
        <div class="rm-sendbar">
          ${batch?'<span class="rm-batch">Odoslané '+batch.done+' / '+batch.total+'</span>'+(!autoRun?button('stopBatch','Zastaviť','rm-stop',batch.stop):''):button('sendAll','Odoslať všetko','',lock||!list.length)}
        </div></div>
        <div class="rm-scroll"><table><thead><tr><th>Dedina</th><th>Vzd.</th><th>Drevo</th><th>Hlina</th><th>Železo</th><th>Spolu</th><th>Akcia</th></tr></thead><tbody>
        ${list.map(v=>'<tr>'+td('<a href="'+esc(v.url)+'" title="'+esc(v.name)+'" target="_blank" rel="noopener">'+esc(v.coord)+'</a>','left')+td(fmt(v.distance))+resourceCells(v.amounts)+td('<b>'+fmt(sum(v.amounts))+'</b>')+td('<div class="rm-actions">'+button('send:'+v.id,'Poslať','',lock)+button('exclude:'+v.id,'×','rm-danger',lock)+'</div>')+'</tr>').join('')||'<tr><td colspan="7" class="left">'+(loadedAt?'Žiadne transporty v pláne.':'Vypočítaj plán.')+'</td></tr>'}
        </tbody></table></div>
        ${villages.length?'<details data-source class="rm-space"><summary>Výber dedín · vylúčené '+c.excluded.length+'</summary><div class="rm-scroll"><table><thead><tr><th>Zahrnúť</th><th class="left">Dedina</th><th>Drevo</th><th>Hlina</th><th>Železo</th><th>Obchodníci</th></tr></thead><tbody>'+villages.filter(v=>!target||v.id!==String(target.id)).map(v=>'<tr>'+td('<input type="checkbox" data-village="'+esc(v.id)+'" '+(!c.excluded.includes(v.id)?'checked':'')+' '+(lock?'disabled':'')+'>')+td(esc(v.coord),'left')+resourceCells(v.resources)+td(fmt(v.merchants))+'</tr>').join('')+'</tbody></table></div></details>':''}
      </div>`;
  }

  // Načítanie údajov pôvodnými hernými rozhraniami.
  function gameUrl(params) {
    const url=new URL('/game.php',location.origin);
    url.searchParams.set('village',game_data.village.id);
    if(Number(game_data.player.sitter)>0)url.searchParams.set('t',game_data.player.id);
    for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
    return url.href;
  }
  function request(params,type='html'){
    return new Promise((resolve,reject)=>$.ajax({url:gameUrl(params),dataType:type,method:'GET',timeout:30000,cache:false})
      .done(resolve).fail((_,status)=>reject(Error('Hra neodpovedala: '+status))));
  }
  function parseOverview(html){
    const doc=new DOMParser().parseFromString(String(html),'text/html');
    const markers=[...doc.querySelectorAll('.quickedit-vn[data-id]')];
    const seen=new Set(), out=[];
    const selectors=['.res.wood,.warn_90.wood,.warn.wood,.res.mwood,.warn_90.mwood,.warn.mwood',
      '.res.stone,.warn_90.stone,.warn.stone,.res.mstone,.warn_90.mstone,.warn.mstone',
      '.res.iron,.warn_90.iron,.warn.iron,.res.miron,.warn_90.miron,.warn.miron'];
    const mobileWarehouses=[...doc.querySelectorAll('.mheader.ressources')];
    const mobileTraders=[...doc.querySelectorAll('.trader_img')];
    const lists=selectors.map(s=>[...doc.querySelectorAll(s)]);
    let warnings=0;
    for(const [i,m] of markers.entries()){
      const id=String(m.dataset.id);
      if(!/^\d+$/.test(id)||seen.has(id))continue;
      seen.add(id);
      const name=m.textContent.trim(), co=name.match(/\b\d{3}\|\d{3}\b/g)?.at(-1);
      let node=m, res=null, warehouse=NaN, merchants=NaN, maxMerchants=NaN;
      for(let depth=0; node && depth<10; depth++,node=node.parentElement){
        const matched=node.querySelectorAll('.quickedit-vn[data-id]');
        if(matched.length>1)break;
        const items=selectors.map(s=>node.querySelector(s));
        if(!items.every(Boolean))continue;
        const r=items.map(x=>parseNum(x.textContent));
        if(!r.every(Number.isFinite))continue;
        // Desktop: suroviny, sklad, obchodníci sú susedné stĺpce.
        const cell=items[2].closest('td');
        if(cell&&node.contains(cell.nextElementSibling)&&node.contains(cell.nextElementSibling?.nextElementSibling)){
          const wh=parseNum(cell.nextElementSibling.textContent);
          const p=pair(cell.nextElementSibling.nextElementSibling.textContent);
          if(Number.isFinite(wh)&&wh>0&&p){res=r;warehouse=wh;[merchants,maxMerchants]=p;break;}
        }
        // Mobil: páruj údaje v rámci konkrétnej dediny, nikdy globálne posuny.
        const whNode=node.querySelector('.mheader.ressources');
        const merchantNode=node.querySelector('.trader_img');
        if(whNode&&merchantNode){
          const wt=whNode.parentElement.textContent.trim();
          const wh=parseNum(wt) || parseNum(wt.replace(/^\D+/, ''));
          const mt=merchantNode.parentElement.textContent.trim();
          const p=pair(mt);
          const free=p?p[0]:parseNum(mt);
          if(Number.isFinite(wh)&&wh>0&&Number.isFinite(free)){
            res=r;warehouse=wh;merchants=free;maxMerchants=p?p[1]:free;break;
          }
        }
      }
      // Bezpečný fallback len keď zoznamy majú presne rovnakú dĺžku.
      if(!res && lists.every(a=>a.length===markers.length)){
        const items=lists.map(a=>a[i]), r=items.map(x=>parseNum(x.textContent));
        const cell=items[2].closest('td');
        if(cell){
          const wh=parseNum(cell.nextElementSibling?.textContent);
          const p=pair(cell.nextElementSibling?.nextElementSibling?.textContent);
          if(Number.isFinite(wh)&&wh>0&&p){res=r;warehouse=wh;[merchants,maxMerchants]=p;}
        }
        if(!res&&mobileWarehouses.length===markers.length&&mobileTraders.length===markers.length){
          const wt=mobileWarehouses[i].parentElement.textContent.trim();
          const wh=parseNum(wt)||parseNum(wt.replace(/^\D+/, ''));
          const mt=mobileTraders[i].parentElement.textContent.trim(), p=pair(mt);
          const free=p?p[0]:parseNum(mt);
          if(Number.isFinite(wh)&&wh>0&&Number.isFinite(free)){res=r;warehouse=wh;merchants=free;maxMerchants=p?p[1]:free;}
        }
      }
      if(!co||!res||!res.every(Number.isSafeInteger)||!Number.isSafeInteger(warehouse)||warehouse<=0||
         !Number.isSafeInteger(merchants)||merchants<0||merchants>maxMerchants){warnings++;continue;}
      out.push({id,coord:co,name,resources:res,warehouse,merchants,maxMerchants,url:gameUrl({village:id,screen:'overview'})});
    }
    return {out,warnings};
  }
  async function fetchTarget(c){
    let data=await request({screen:'api',ajax:'target_selection',input:c,type:'coord'},'json');
    if(data?.response?.villages)data=data.response;
    const v=data?.villages?.find(x=>Number(x.x)===Number(c.split('|')[0])&&Number(x.y)===Number(c.split('|')[1]));
    if(!v||!/^\d+$/.test(String(v.id)))throw Error('Cieľová dedina '+c+' nebola nájdená.');
    return {...v,id:String(v.id)};
  }
  function readNumber(id,min,max,integer=true) {
    const el=root.querySelector('#rm-'+id);
    const v=Number(el?.value);
    if(!el||el.value.trim()===''||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))throw Error('Skontroluj hodnotu: '+(el?.closest('label')?.textContent.trim()||id));
    return v;
  }
  function captureQuick(){
    const c=campaign();
    if(!root.querySelector('#rm-quickGoal')||!c)return;
    const reserve=readNumber('quickReserve',0,100);
    const goal=readNumber('quickGoal',1,10000000), discount=readNumber('quickDiscount',0,99,false);
    if(c.discount!==discount&&sum(c.sent)&&!confirm('Zmena zľavy spätne prepočíta doterajšie pokrytie. Pokračovať?'))throw Error('Zmena zľavy zrušená.');
    state.settings.reserve=reserve;c.goal=goal;c.discount=discount;
  }
  function checkPlan(){
    if(!plannedConfig || plannedConfig!==configFingerprint()){message('Nastavenia sa zmenili. Vypočítaj plán.','warn');return false;}
    if(Date.now()-loadedAt>5*60*1000){changed();message('Plán je starší ako 5 minút. Vypočítaj nový.','warn');render();return false;}
    const get=id=>root.querySelector('#rm-'+id)?.value;
    const c=campaign(),s=state.settings;
    if(!c||get('quickReserve')===''||Number(get('quickReserve'))!==s.reserve||Number(get('quickGoal'))!==c.goal||
       get('quickDiscount')===''||Number(get('quickDiscount'))!==c.discount){
      message('Nastavenia sa zmenili. Najprv vypočítaj plán.','warn');return false;
    }
    return true;
  }
  async function calculate(refresh=true, automatic=false) {
    if(transportLocked()||batch||(!automatic&&autoRun)||!campaign()||(automatic&&(!autoRun||autoRun.stop)))return false;
    if(!automatic){
      try{captureQuick();}catch(e){message(e.message,'error');return false;}
      if(!save())return false;
    }
    changed(); const seq=generation;
    loading=true; message('Načítavam dediny…');render();
    try{
      const active=state.active, c=campaign(), s=state.settings;
      if(refresh || !loadedAt || Date.now()-loadedAt>120000 || !target){
        const [html,t]=await Promise.all([request({screen:'overview_villages',mode:'prod',page:-1,group:0}),fetchTarget(active)]);
        if(seq!==generation||(automatic&&(!autoRun||autoRun.stop)))return false;
        const parsed=parseOverview(html);
        if(!parsed.out.length)throw Error('Nenašli sa použiteľné dediny. Otvor Prehľady → Produkcia a skontroluj formát tabuľky.');
        villages=parsed.out;overviewWarnings=parsed.warnings;target=t;loadedAt=Date.now();
      }
      if(seq!==generation||(automatic&&(!autoRun||autoRun.stop)))return false;
      const coords=new Set((s.filter.match(/\d{3}\|\d{3}/g)||[]));
      if(s.filter.trim()&&!coords.size)throw Error('Filter súradníc neobsahuje platný formát 500|500.');
      const sources=villages.filter(v=>v.id!==target.id&&!c.excluded.includes(v.id)&&(!coords.size||coords.has(v.coord)))
        .map(v=>{
          const keep=Math.ceil(v.warehouse*s.reserve/100), available=v.resources.map(x=>Math.max(0,x-keep));
          const free=Math.max(0,v.merchants-s.merchantReserve),cap=free*s.carry,distance=dist(v.coord,active);
          return {...v,available,cap,free,distance,targetId:target.id,targetCoord:active};
        }).filter(v=>v.cap>0&&sum(v.available)>0&&Math.min(sum(v.available),v.cap)>=s.min&&(!s.range||v.distance<=s.range))
        .sort((a,b)=>a.distance-b.distance);
      const costs=costsFor(c.discount), current=credit(c);
      let result;
      if(s.mode==='goal')result=optimize(sources,costs,current,c.goal,true);
      else if(s.mode==='coins')result=optimize(sources,costs,current);
      else if(s.mode==='equal')result=optimize(sources,[1,1,1],ZERO());
      else if(s.mode==='custom'){
        if(!sum(s.ratios))throw Error('Vlastný pomer nesmie byť nulový.');
        result=optimize(sources,s.ratios,ZERO());
      }else{
        const allowed=s.mode==='max'?[1,1,1]:[s.mode==='wood'?1:0,s.mode==='clay'?1:0,s.mode==='iron'?1:0];
        const max=sources.reduce((a,v)=>add(a,v.available.map((x,j)=>allowed[j]?Math.min(x,v.cap):0)),ZERO());
        result=allocate(sources,max);
      }
      plan=result.rows;plannedConfig=configFingerprint();
      message(overviewWarnings?'Vynechané nečitateľné dediny: '+overviewWarnings:'',overviewWarnings?'warn':'');return true;
    }catch(e){plan=[];plannedConfig=null;message(e.message,'error');return false;}
    finally{loading=false;render();}
  }
  // Manuálny transport: potvrdenie a evidencia len po odpovedi herného API.
  // Každý čakajúci transport zapíšeme pred POST, aby prežil aj obnovu stránky.
  function commitTransport(c,p){
    c.sent=add(c.sent,p.amounts);c.round=add(c.round,p.amounts);
    log(c,p.sourceCoord+' → '+p.targetCoord+' • odoslané','success',p.amounts);
    c.pending=null;
  }
  async function send(id,fromBatch=false){
    if(transportLocked()||(!fromBatch&&(batch||autoRun))||(fromBatch&&(!batch||batch.stop))||!checkPlan())return false;
    const v=plan.find(x=>x.id===id), c=campaign(), s=state.settings;
    if(!v||!target||v.targetId!==target.id||v.targetCoord!==state.active||!sum(v.amounts))return false;
    const p={id:Date.now()+'-'+Math.random().toString(36).slice(2),sourceID:v.id,sourceCoord:v.coord,targetID:v.targetId,targetCoord:v.targetCoord,amounts:v.amounts.slice(),at:new Date().toISOString()};
    c.pending=p;
    if(!save()){c.pending=null;render();return false;}
    busy=true;message(fromBatch?'':'Odosielam '+v.coord+'…');render();
    return new Promise(resolve=>{
      let settled=false;
      const finish=(status,msg)=>{
        if(settled)return;
        settled=true;clearTimeout(timer);busy=false;
        let ok=false;
        if(status==='ok'){
          commitTransport(c,p);
          plan=plan.filter(x=>x.id!==v.id);
          const snapshot=villages.find(x=>x.id===v.id);
          if(snapshot){snapshot.resources=snapshot.resources.map((x,j)=>Math.max(0,x-p.amounts[j]));snapshot.merchants=Math.max(0,snapshot.merchants-Math.ceil(sum(p.amounts)/s.carry));}
          ok=save();
          if(ok){
            if(fromBatch&&batch)batch.done++;
            message(fromBatch?'':'Odoslané: '+v.coord+' • '+fmt(sum(p.amounts)),'success');
          }else message('Server potvrdil transport, ale uloženie zlyhalo. Obnov stránku a over transport.','error');
        }else{
          log(c,v.coord+' → '+p.targetCoord+' • stav neoverený: '+msg,'warn',p.amounts);
          changed();save();message('Transport neoverený. '+msg+' Skontroluj trhovisko.','warn');
        }
        try{render();}finally{resolve(ok);}
      };
      const timer=setTimeout(()=>finish('unknown','Časový limit odpovede.'),30000);
      try{
        const req=TribalWars.post('market',{ajaxaction:'map_send',village:v.id},{target_id:v.targetId,wood:p.amounts[0],stone:p.amounts[1],iron:p.amounts[2]},function(resp){
          if(!resp||resp.error||resp.errors||resp.success===false||(!resp.message&&resp.success!==true)){
            finish('unknown',String(resp?.error||resp?.message||'Neznáma odpoveď servera.'));return;
          }
          finish('ok',typeof resp.message==='string'?resp.message:'');
        },false);
        if(req&&typeof req.fail==='function')req.fail(()=>finish('unknown','Sieťová alebo herná chyba.'));
      }catch(e){finish('unknown',e.message);}
    });
  }
  // Dávka je výslovne spustená používateľom; nikdy neposiela súbežné POSTy.
  // Stop nezruší už odoslaný POST, iba zabráni ďalšiemu.
  const delay=()=>250+Math.floor(Math.random()*251);
  async function startBatch(automatic=false){
    if(transportLocked()||batch||(!automatic&&autoRun)||(automatic&&(!autoRun||autoRun.stop))||!plan.length||!checkPlan())return false;
    const items=sortedPlan().map(v=>v.id);
    if(!automatic&&!confirm('Odoslať '+items.length+' transportov ('+fmt(sum(totals()))+' surovín) do '+state.active+'?'))return false;
    const job={total:items.length,done:0,stop:false};
    batch=job;message('');render();
    let failed=false;
    try{
      for(let i=0;i<items.length;i++){
        if(job.stop || transportLocked())break;
        const ok=await send(items[i],true);
        if(!ok){failed=true;break;}
        if(job.stop||i===items.length-1)break;
        await new Promise(resolve=>setTimeout(resolve,delay()));
      }
      if(job.done===job.total && !transportLocked()){
        const c=campaign();
        if(sum(c.round)){
          recordRound(c);
          if(!save()){failed=true;}
        }
        if(!failed)message(automatic?'':'Hotovo: '+job.done+' / '+job.total+' transportov. Otočka uložená.','success');
      }else if(job.stop && !transportLocked() && !failed)message('Zastavené: '+job.done+' / '+job.total+' transportov.','warn');
      else if(!failed&&!notice)message('Dávka pozastavená: '+job.done+' / '+job.total+'.','warn');
      return !failed&&job.done===job.total&&!transportLocked();
    }catch(e){message('Dávka zastavená: '+e.message,'error');return false;}
    finally{batch=null;render();}
  }
  function stopBatch(){
    if(!batch)return;
    batch.stop=true;render();
  }
  // Intervalový režim funguje iba na otvorenej stránke. Ukladá sa interval,
  // nie aktívny beh. Po obnovení stránky musí používateľ opäť kliknúť Spustiť.
  function goalDone(){
    const c=campaign();
    return !!c&&state.settings.mode==='goal'&&covered(credit(c),costsFor(c.discount))>=c.goal;
  }
  function clockLabel(ms){
    const sec=Math.max(0,Math.ceil(ms/1000));
    const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),r=sec%60;
    return (h?String(h).padStart(2,'0')+':':'')+String(m).padStart(2,'0')+':'+String(r).padStart(2,'0');
  }
  function updateClock(){
    const el=root.querySelector('#rm-auto-clock');
    if(!el||!autoRun)return;
    const a=autoRun;
    el.textContent=a.stop?'Zastavujem…':a.running?(loading?'Načítavam nové transporty…':batch?'Odosielam '+batch.done+' / '+batch.total+'…':'Pripravujem otočku…'):'Ďalšia otočka o '+clockLabel(a.nextAt-Date.now());
  }
  function endAuto(run, msg='',type=''){
    if(autoRun!==run)return;
    clearTimeout(run.timer);clearInterval(run.clock);
    autoRun=null;
    if(msg)message(msg,type);
    render();
  }
  function stopAuto(msg='Intervalový režim zastavený.',type='warn'){
    const a=autoRun;if(!a)return;
    a.stop=true;a.stopMessage=msg;a.stopType=type;
    clearTimeout(a.timer);
    if(batch)batch.stop=true;
    // Načítavanie sa môže dokončiť, ale jeho výsledok sa už nepoužije.
    if(!a.running){endAuto(a,msg,type);return;}
    if(loading)generation++;
    render();
  }
  function scheduleAuto(a){
    if(autoRun!==a||a.stop)return;
    const remaining=Math.max(0,a.nextAt-Date.now());
    a.timer=setTimeout(()=>{
      if(autoRun!==a||a.stop)return;
      if(Date.now()<a.nextAt){scheduleAuto(a);return;}
      runAuto(a);
    },remaining);
    updateClock();
  }
  async function runAuto(a){
    if(autoRun!==a||a.stop||a.running)return;
    if(transportLocked()||batch){endAuto(a,'Automatika zastavená: neoverený transport alebo chyba.','warn');return;}
    if(goalDone()){endAuto(a,'Cieľ mincí dosiahnutý.','success');return;}
    a.running=true;a.startedAt=Date.now();a.nextAt=0;message('');render();
    let ok=false;
    try{
      ok=await calculate(true,true);
      if(a.stop||autoRun!==a)return;
      if(!ok||transportLocked()){endAuto(a,notice||'Načítanie zlyhalo.','error');return;}
      if(plan.length){
        ok=await startBatch(true);
        if(a.stop||autoRun!==a)return;
        if(!ok||transportLocked()){endAuto(a,notice||'Odosielanie zastavené: chyba.','warn');return;}
        a.cycles++;
      }else{
        // Ak nie sú voľní obchodníci alebo suroviny, iba čakaj na ďalší interval.
        message('');
      }
      if(goalDone()){endAuto(a,'Cieľ mincí dosiahnutý.','success');return;}
      // Odstup od začiatku predchádzajúceho cyklu; vynechaj zmeškané časy.
      const now=Date.now(), periods=Math.max(1,Math.floor((now-a.startedAt)/a.intervalMs)+1);
      a.nextAt=a.startedAt+periods*a.intervalMs;
      a.running=false;render();scheduleAuto(a);
    }catch(e){endAuto(a,'Automatika zastavená: '+e.message,'error');}
    finally{
      if(autoRun===a&&a.stop)endAuto(a,a.stopMessage||'Intervalový režim zastavený.',a.stopType||'warn');
    }
  }
  function startAuto(){
    if(isLocked()||!campaign())return;
    const raw=root.querySelector('#rm-interval')?.value,ms=parseInterval(raw);
    if(ms===null){message('Zadaj interval od 1m do 24h (napr. 30m).','warn');return;}
    try{captureQuick();}catch(e){message(e.message,'warn');return;}
    state.settings.interval=String(raw).trim();
    // Zmena cieľa alebo rezervy zneplatní starý plán; beh vždy načíta nový.
    changed();
    if(!save()){render();return;}
    if(goalDone()){message('Cieľ mincí už je dosiahnutý.','success');render();return;}
    const mode=modeNames.find(x=>x[0]===state.settings.mode)?.[1]||state.settings.mode;
    if(!confirm('Spustiť opakované transporty do '+state.active+' každých '+fmt(ms/60000)+' min? Režim: '+mode+'. Prvá otočka ihneď; ďalšie iba pri otvorenej stránke.')){render();return;}
    const a={intervalMs:ms,cycles:0,stop:false,running:false,timer:null,clock:null,nextAt:0};
    autoRun=a;a.clock=setInterval(updateClock,1000);
    runAuto(a);
  }
  function resolvePending(confirmed){
    const entry=Object.entries(state.campaigns).find(([,v])=>v.pending);
    if(!entry||busy||batch||autoRun||storageProblem)return;
    const [co,c]=entry,p=c.pending;
    if(!confirm(confirmed?'Potvrdzuješ, že si transport našiel medzi odoslanými transportmi?':'Potvrdzuješ, že transport neodišiel?'))return;
    if(confirmed)commitTransport(c,p);
    else{log(c,p.sourceCoord+' → '+co+' • ručne overené ako neodoslané','warn',p.amounts);c.pending=null;}
    changed();loadedAt=0;save();message('Stav ručne zaznamenaný. Načítaj nový plán.','success');render();
  }
  function recordRound(c){
    c.rounds.push({at:new Date().toISOString(),amounts:c.round.slice()});
    log(c,'Otočka #'+c.rounds.length+' ukončená','info',c.round.slice());c.round=ZERO();
  }
  function finishRound(){
    const c=campaign(); if(!c||!sum(c.round))return;
    if(!confirm('Ukončiť aktuálnu otočku s '+fmt(sum(c.round))+' surovinami?'))return;
    recordRound(c);
    if(save())message('Otočka uložená.','success');render();
  }
  function download(name,contents,type){
    const url=URL.createObjectURL(new Blob([contents],{type})),a=document.createElement('a');
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function exportLog(){
    const c=campaign();if(!c)return;
    const costs=costsFor(c.discount), cur=credit(c), missing=deficit(c.goal,costs,cur);
    const lines=['Resource Manager V2','Cieľ: '+state.active+' | '+fmt(c.goal)+' mincí | zľava '+fmt(c.discount)+' %',
      'Cena mince: '+costs.map(fmt).join(' / '),'Potvrdené transporty: '+c.sent.map(fmt).join(' / '),
      'Pokryté mince: '+fmt(covered(cur,costs)),'Chýbajúce suroviny: '+missing.map(fmt).join(' / '),
      '',...c.log.map(x=>timestamp(x.at)+' | '+x.msg+(x.amounts?' | '+x.amounts.map(fmt).join(' / '):'')),
      '',...c.rounds.map((x,i)=>'Otočka '+(i+1)+' | '+timestamp(x.at)+' | '+x.amounts.map(fmt).join(' / '))];
    download('Resource_Manager_'+state.active.replace('|','-')+'.txt',lines.join('\n'),'text/plain;charset=utf-8');
  }
  function updateGoal(){
    const c=campaign(), next={goal:readNumber('goal',1,10000000),discount:readNumber('discount',0,99,false),minted:readNumber('minted',0,1000000000),initial:[0,1,2].map(i=>readNumber('initial'+i,0,1000000000000))};
    const change=c.discount!==next.discount && sum(c.sent);
    if(change&&!confirm('Zmena zľavy spätne prepočíta odhad zo všetkých doterajších transportov. Pokračovať?'))return;
    Object.assign(c,next);changed();save();message('Cieľ a zľava uložené. Vypočítaj nový plán.','success');render();
  }
  function updateSettings(){
    const s=state.settings;
    const next={mode:root.querySelector('#rm-mode').value,sort:root.querySelector('#rm-sort').value,reserve:readNumber('reserve',0,100),merchantReserve:readNumber('merchantReserve',0,10000),
      carry:readNumber('carry',1,100000),range:readNumber('range',0,2000,false),min:readNumber('min',0,100000000),minutes:readNumber('minutes',0,1000,false),
      filter:root.querySelector('#rm-filter').value.trim(),ratios:[0,1,2].map(i=>readNumber('ratio'+i,0,100000))};
    if(next.filter&&!next.filter.match(/\d{3}\|\d{3}/))throw Error('Použi platné súradnice.');
    if(!sum(next.ratios))throw Error('Vlastný pomer nesmie byť nulový.');
    Object.assign(s,next);changed();save();message('Nastavenia uložené. Vypočítaj nový plán.','success');render();
  }
  function selectTarget(co){
    if(isLocked())return;
    if(!co||!state.campaigns[co])return;
    state.active=co;tab='plan';target=null;loadedAt=0;changed();save();message('Vybraný cieľ '+co+'. Načítaj dediny.');render();
  }
  function close(){
    if(busy||loading||batch||autoRun)return;
    window.removeEventListener('storage',storageListener);root.remove();style.remove();
  }
  function storageListener(e){
    if(e.key!==key && e.key!==null)return;
    if(e.newValue!==savedRaw){storageProblem='Údaje boli zmenené v inej karte. Obnov stránku pred ďalším transportom.';
      changed();message(storageProblem,'error');if(autoRun)stopAuto(storageProblem,'error');render();}
  }
  window.addEventListener('storage',storageListener);
  root.addEventListener('change',e=>{
    if(isLocked())return;
    try{
      const el=e.target,c=campaign();
      if(el.id==='rm-active'){selectTarget(el.value);return;}
      if(el.dataset.village&&c){
        c.excluded=c.excluded.filter(x=>x!==el.dataset.village);
        if(!el.checked)c.excluded.push(el.dataset.village);
        changed();save();message('Výber dedín uložený. Vypočítaj nový plán.','success');render();
        const d=root.querySelector('details[data-source]');if(d)d.open=true;
      }
      if(el.id==='rm-interval'){
        const ms=parseInterval(el.value);
        if(ms!==null){state.settings.interval=el.value.trim();if(plannedConfig){const old=JSON.parse(plannedConfig);old.settings.interval=state.settings.interval;plannedConfig=JSON.stringify(old);}save();}
      }
    }catch(err){message(err.message,'error');}
  });
  root.addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if(!btn||btn.disabled||!root.contains(btn))return;
    const action=btn.dataset.action;
    if(btn.dataset.tab&&!busy&&!loading&&!batch&&!autoRun){tab=btn.dataset.tab;render();return;}
    if(action==='stopAuto'){stopAuto();return;}
    if(action==='stopBatch'){stopBatch();return;}
    if(action==='close'){close();return;}
    if(action==='export'){exportLog();return;}
    if(action==='backup'){download('Resource_Manager_V2_backup.json',JSON.stringify(state,null,2),'application/json');return;}
    if(action==='resolveYes'||action==='resolveNo'){resolvePending(action==='resolveYes');return;}
    if(isLocked())return;
    try{
      if(action==='addTarget'||action==='newTargetPrompt'){
        const raw=action==='newTargetPrompt'?prompt('Súradnice cieľovej dediny (500|500):',''):root.querySelector('#rm-newTarget').value;
        if(raw===null)return;
        const co=coord(raw);
        if(!co)throw Error('Zadaj platné súradnice vo formáte 500|500.');
        if(!state.campaigns[co])state.campaigns[co]=newCampaign();
        selectTarget(co);return;
      }
      if(action==='refresh'||action==='calculate'){tab='plan';calculate(true);return;}
      if(!campaign())return;
      if(action==='startAuto'){startAuto();return;}
      if(action==='sendAll'){startBatch();return;}
      if(action==='goalTab'){tab='goal';render();return;}
      if(action==='saveGoal'){updateGoal();return;}
      if(action==='saveSettings'){updateSettings();return;}
      if(action==='finishRound'){finishRound();return;}
      if(action==='reset'){
        if(!confirm('Vynulovať všetky transporty, otočky, históriu a ručne evidované mince pre '+state.active+'? Cieľ a zľava zostanú.'))return;
        const old=campaign();state.campaigns[state.active]={...newCampaign(),goal:old.goal,discount:old.discount,excluded:old.excluded.slice()};
        changed();save();message('Nová kampaň pripravená.','success');render();return;
      }
      if(action==='clearExcluded'){
        campaign().excluded=[];changed();save();message('Vylúčenie dedín zrušené.','success');render();return;
      }
      if(action?.startsWith('send:')){send(action.slice(5));return;}
      if(action?.startsWith('exclude:')){
        const id=action.slice(8);campaign().excluded=[...new Set([...campaign().excluded,id])];changed();
        save();message('Dedina vylúčená. Vypočítaj nový plán.','success');render();return;
      }
    }catch(err){message(err.message,'error');}
  });
  if(storageProblem)message(storageProblem,'error');
  else if(state.active&&campaign())message('');
  render();
  root.scrollIntoView({block:'start',behavior:'smooth'});
})();
