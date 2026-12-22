import { useState, useEffect, useRef } from "react";

// --- Storage ------------------------------------------------------------------
const SK = "fpap-v9";
function load() {
  try { const r = localStorage.getItem(SK); return r ? JSON.parse(r) : null; } catch { return null; }
}
function save(pool, hist, sess) {
  try {
    const cur = load() || {};
    localStorage.setItem(SK, JSON.stringify({
      pool:    pool    !== undefined ? pool    : (cur.pool    || []),
      history: hist    !== undefined ? hist    : (cur.history || []),
      session: sess    !== undefined ? sess    : (cur.session || null),
    }));
  } catch(e) { console.error(e); }
}
function checkAdmin(u, p) { return u.trim().toLowerCase() === "admin" && p === "fpap2025"; }

// --- Design tokens ------------------------------------------------------------
const C = {
  bg: "#09090b", bg1: "#111113", bg2: "#18181b", bg3: "#27272a",
  border: "#2d2d30", gold: "#d4a017", goldD: "#8a6510",
  text: "#fafaf9", muted: "#71717a", muted2: "#a1a1aa",
  red: "#ef4444", green: "#22c55e", purple: "#a855f7",
};

// --- Prizes -------------------------------------------------------------------
// Art. 5.2: percentatges de repartiment segons places premiades
const SPLITS = {
  1:[1], 2:[.65,.35], 3:[.5,.3,.2], 4:[.45,.27,.18,.1], 5:[.4,.25,.17,.11,.07],
  6:[.36,.23,.16,.11,.08,.06], 7:[.34,.21,.15,.11,.08,.06,.05], 8:[.32,.2,.14,.11,.08,.06,.05,.04],
  9:[.3,.2,.14,.1,.08,.06,.05,.04,.03], 10:[.29,.19,.14,.1,.08,.06,.05,.04,.03,.02],
  11:[.28,.18,.13,.1,.08,.06,.05,.04,.03,.03,.02], 12:[.27,.17,.13,.1,.08,.06,.05,.04,.03,.03,.02,.02],
};
// Art. 5.1: places premiades segons el total d'entrades (buy-ins + recompres)
function paidByEntries(e) {
  if(e<=7)return 1; if(e<=14)return 2; if(e<=22)return 3; if(e<=30)return 4; if(e<=39)return 5; if(e<=49)return 6;
  if(e<=59)return 7; if(e<=69)return 8; if(e<=79)return 9; if(e<=89)return 10; if(e<=99)return 11; return 12;
}
const f2 = n => Math.round(n * 100) / 100;
const num = x => { const v = parseFloat(x); return isNaN(v) ? 0 : v; };
// Tot en euros ENTERS (el pagament es en efectiu des d'un pot)
function prizeList(net, np, splits) {
  // Art. 5.2: cada premi s'arrodoneix a l'euro i la diferencia va al primer classificat
  const sp = splits || SPLITS[np] || SPLITS[1];
  const total = Math.round(net);
  const arr = sp.map(x => Math.round(total * x));
  arr[0] = total - arr.slice(1).reduce((a, b) => a + b, 0);
  return arr;
}
// Art. 5 + Art. 2: el pot es reparteix entre els premiats un cop descomptats els desperfectes
function calcMoney(entries, buyIn, bountyR, damages) {
  const pot = Math.round(entries * buyIn * (1 - (bountyR || 0)));
  const dmg = Math.min(Math.max(Math.round(num(damages)), 0), pot);
  const net = pot - dmg;
  const np = paidByEntries(entries);
  return {entries, pot, dmg, net, np, prizes: prizeList(net, np)};
}
// Bounty per cap en euros enters (com a minim 1 euro i sempre queda 1 euro per al premi)
function bountyPerHead(buyIn, bpct, isBounty) {
  if(!isBounty) return 0;
  return Math.min(buyIn - 1, Math.max(1, Math.round(buyIn * bpct / 100)));
}
// Desglossa un import en bitllets i monedes (per pagar des del pot)
function cashBreakdown(a) {
  const den = [50, 20, 10, 5, 2, 1];
  const out = []; let r = Math.round(a);
  den.forEach(d => { const q = Math.floor(r / d); if(q > 0) { out.push(q > 1 ? q + "x" + d : "" + d); r -= q * d; } });
  return out.join(" + ");
}
// Pagaments des del pot en efectiu: premis + bounties/sobres + sobrant de bounties sense cobrar
function buildPayouts(fp, finalists, money, isBounty, mode, buyIn) {
  const potCash = money.cashIn != null ? money.cashIn : money.entries * buyIn;
  const pay = {};
  fp.forEach(p => { pay[p.name] = {name: p.name, emoji: p.emoji, prize: 0, bounty: isBounty ? Math.round(p.cashed || 0) : 0, extra: 0}; });
  finalists.forEach((f, i) => { if(pay[f.name]) pay[f.name].prize = money.prizes[i] || 0; });
  const bountyCash = Object.keys(pay).reduce((a, n) => a + pay[n].bounty, 0);
  const leftover = potCash - (money.net + money.dmg + (money.fee || 0) + (money.trophy || 0) + bountyCash);
  let keep = 0;
  const m = mode || "winner";
  if(leftover > 0) {
    if(m === "winner" && finalists[0] && pay[finalists[0].name]) pay[finalists[0].name].extra = leftover;
    else if(m === "itm") { const ex = prizeList(leftover, money.np); finalists.forEach((f, i) => { if(pay[f.name]) pay[f.name].extra += ex[i] || 0; }); }
    else keep = leftover;
  } else if(leftover < 0) keep = leftover;
  const payouts = Object.keys(pay).map(n => ({...pay[n], amount: pay[n].prize + pay[n].bounty + pay[n].extra}))
    .filter(p => p.amount > 0).sort((a, b) => b.amount - a.amount);
  return {payouts, potCash, leftover, keep, bountyCash};
}
// Art. 4: Any 1 = 2025. Temporada 1 = gener-juny, Temporada 2 = juliol-desembre
function seasonOf(dateStr) {
  const d = String(dateStr || "");
  const y = parseInt(d.slice(0,4), 10), m = parseInt(d.slice(5,7), 10);
  if(!y || !m) return null;
  const year = y - 2024, season = m <= 6 ? 1 : 2;
  return {year, season, label:`Any ${year} - Temporada ${season}`, short:`A${year}-T${season}`};
}
const MEDALS = ["1r","2n","3r","4t","5e","6e","7e","8e","9e","10e","11e","12e"];
const MCOL   = [C.gold, "#94a3b8", "#cd7c2e"].concat(Array(9).fill(C.muted));
const fmt_t  = s => `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;

// --- Formats -----------------------------------------------------------------
const FMTS = [
  {id:"normal",   label:"Normal",         emoji:"🃏", color:"#22c55e", bounty:false, rebuy:true,  bpct:0},
  {id:"bounty",   label:"Bounty",         emoji:"💀", color:"#f97316", bounty:true,  rebuy:true,  bpct:40},
  {id:"mystery",  label:"Mystery Bounty", emoji:"🎭", color:"#a855f7", bounty:true,  rebuy:true,  bpct:40},
];
const getFmt = id => FMTS.find(f => f.id === id) || FMTS[0];

// --- Blind generator ---------------------------------------------------------
const BL = [5,10,15,20,25,30,40,50,60,75,100,125,150,200,250,300,400,500,600,800,1000,1200,1500,2000,2500,3000,4000,5000,6000,8000,10000,15000,20000,30000,50000,75000,100000];
function snapB(v) { return BL.reduce((b,x) => Math.abs(x-v) < Math.abs(b-v) ? x : b, BL[0]); }
function genBlinds(chips, players, maxT, durMins, startH, fmt, lvlOverride) {
  const cM = fmt.cm || 1, lM = fmt.lm || 1;
  const stack = chips * cM;
  const avg = players / Math.max(1, Math.ceil(players / maxT));
  // Mes jugadors per taula = mans mes llargues = nivells mes llargs.
  // Segons per ma aproximats: 2 jugadors ~62s, 6 jugadors ~96s, 9 jugadors ~121s.
  const secPerHand = 45 + 8.5 * Math.max(2, Math.min(10, avg));
  const sizeF = secPerHand / 96;                 // 1.0 = taula de 6
  const base = durMins / 14;                     // ~14 nivells durant la duracio triada
  const auto = Math.max(10, Math.min(30, Math.round(base * sizeF * lM / 5) * 5));
  const lvlMins = lvlOverride > 0 ? lvlOverride : auto;
  const nLvl = Math.max(16, Math.ceil(durMins / lvlMins) + 4);
  let li = BL.indexOf(snapB(stack * .01)); if(li < 0) li = 0;
  return recalcBlinds(Array.from({length: nLvl}, (_, i) => {
    const sb = BL[Math.min(li, BL.length-1)];
    const res = {level: i+1, sb, bb: sb*2, ante: (i >= 7 && stack >= 1000) ? sb : 0, mins: lvlMins, time: ""};
    li += (i < 6 ? 1 : 2);
    return res;
  }), startH);
}
// Recalcula el numero de nivell i l'hora d'inici (startH pot ser 17.5 = 17:30). Els descansos no compten com a nivell.
function recalcBlinds(list, startH) {
  let sm = 0, lv = 0;
  const base = Math.round((startH || 0) * 60);
  return list.map(b => {
    const t = base + sm;
    sm += (b.mins || 0);
    if(!b.brk) lv++;
    return {...b, level: b.brk ? 0 : lv, time: String(Math.floor(t / 60) % 24).padStart(2,"0") + ":" + String(t % 60).padStart(2,"0")};
  });
}
function BlindsEditor({levels, startH, edit, onChange, color, curLvl, minDel}) {
  const col = color || C.gold;
  const total = levels.reduce((a, b) => a + (b.mins || 0), 0);
  const endT = Math.round((startH || 0) * 60) + total;
  const endH = Math.floor(endT / 60) % 24, endM = endT % 60;
  const inp = {background:C.bg2,border:"1px solid " + C.border,borderRadius:6,color:C.text,padding:"6px 2px",fontSize:12,width:"100%",boxSizing:"border-box",textAlign:"center",fontFamily:"inherit"};
  const cols = edit ? "26px 1fr 1fr 1fr 1fr 46px" : "28px 1fr 1fr 1fr 1fr 52px";
  const upd = (i, field, v) => {
    const nv = Math.max(0, parseInt(v, 10) || 0);
    onChange(recalcBlinds(levels.map((b, j) => {
      if(j !== i) return b;
      const nb = {...b}; nb[field] = nv;
      if(field === "sb" && b.bb === b.sb * 2) nb.bb = nv * 2;
      return nb;
    }), startH));
  };
  const del = i => onChange(recalcBlinds(levels.filter((_, j) => j !== i), startH));
  const ins = i => {
    const b = levels[i]; const nx = levels[i + 1];
    let mid = nx && !nx.brk ? Math.round((b.sb + nx.sb) / 2) : Math.round(b.sb * 1.5);
    if(mid <= b.sb) mid = b.sb + 5;
    const nl = levels.slice();
    nl.splice(i + 1, 0, b.brk ? {...b} : {...b, sb: mid, bb: mid * 2, ante: b.ante > 0 ? mid : 0});
    onChange(recalcBlinds(nl, startH));
  };
  const addBreak = () => onChange(recalcBlinds(levels.concat([{brk:true, sb:0, bb:0, ante:0, mins:10}]), startH));
  return (
    <div>
      <div style={{fontSize:11,color:C.muted2,marginBottom:8}}>{levels.filter(b=>!b.brk).length} nivells - {Math.floor(total/60)}h {total%60}min en total - acaba cap a les {String(endH).padStart(2,"0")}:{String(endM).padStart(2,"0")}</div>
      <div style={{display:"grid",gridTemplateColumns:cols,gap:4,fontSize:9,color:C.muted,fontWeight:700,letterSpacing:1,marginBottom:4,textAlign:"center"}}>
        <div>NIV</div><div>SB</div><div>BB</div><div>ANTE</div><div>MIN</div><div>{edit ? "" : "HORA"}</div>
      </div>
      <div style={{maxHeight:360,overflowY:"auto"}}>
        {levels.map((b, i) => {
          const cur = curLvl === i;
          const canDel = levels.length > 1 && i >= (minDel || 0);
          if(b.brk) {
            return edit ? (
              <div key={i} style={{display:"grid",gridTemplateColumns:cols,gap:4,alignItems:"center",marginBottom:4}}>
                <div style={{textAlign:"center",fontSize:12}}>☕</div>
                <div style={{gridColumn:"2 / 5",textAlign:"center",fontSize:11,fontWeight:700,color:C.green}}>DESCANS</div>
                <input type="number" inputMode="numeric" value={b.mins} onChange={e=>upd(i,"mins",e.target.value)} style={inp} />
                <div style={{display:"flex",gap:2}}>
                  <button onClick={()=>ins(i)} style={{flex:1,background:C.bg2,border:"1px solid " + C.border,color:C.muted2,borderRadius:5,cursor:"pointer",fontSize:11,padding:"5px 0",fontFamily:"inherit"}}>+</button>
                  <button onClick={()=>canDel&&del(i)} style={{flex:1,background:C.bg2,border:"1px solid " + C.border,color:canDel?C.red:C.border,borderRadius:5,cursor:canDel?"pointer":"default",fontSize:11,padding:"5px 0",fontFamily:"inherit"}}>x</button>
                </div>
              </div>
            ) : (
              <div key={i} style={{display:"grid",gridTemplateColumns:cols,gap:4,alignItems:"center",padding:"5px 0",textAlign:"center",fontSize:12,background:cur?C.green+"18":C.green+"0d",borderLeft:cur?"2px solid " + C.green:"2px solid transparent",borderBottom:"1px solid " + C.border}}>
                <div>☕</div>
                <div style={{gridColumn:"2 / 5",color:C.green,fontWeight:700,fontSize:11}}>DESCANS</div>
                <div style={{color:C.muted}}>{b.mins}</div>
                <div style={{color:C.muted,fontSize:10}}>{b.time}</div>
              </div>
            );
          }
          return edit ? (
            <div key={i} style={{display:"grid",gridTemplateColumns:cols,gap:4,alignItems:"center",marginBottom:4}}>
              <div style={{textAlign:"center",fontSize:11,color:cur?col:C.muted,fontWeight:700}}>{b.level}</div>
              <input type="number" inputMode="numeric" value={b.sb} onChange={e=>upd(i,"sb",e.target.value)} style={inp} />
              <input type="number" inputMode="numeric" value={b.bb} onChange={e=>upd(i,"bb",e.target.value)} style={inp} />
              <input type="number" inputMode="numeric" value={b.ante} onChange={e=>upd(i,"ante",e.target.value)} style={inp} />
              <input type="number" inputMode="numeric" value={b.mins} onChange={e=>upd(i,"mins",e.target.value)} style={inp} />
              <div style={{display:"flex",gap:2}}>
                <button onClick={()=>ins(i)} style={{flex:1,background:C.bg2,border:"1px solid " + C.border,color:C.muted2,borderRadius:5,cursor:"pointer",fontSize:11,padding:"5px 0",fontFamily:"inherit"}}>+</button>
                <button onClick={()=>canDel&&del(i)} style={{flex:1,background:C.bg2,border:"1px solid " + C.border,color:canDel?C.red:C.border,borderRadius:5,cursor:canDel?"pointer":"default",fontSize:11,padding:"5px 0",fontFamily:"inherit"}}>x</button>
              </div>
            </div>
          ) : (
            <div key={i} style={{display:"grid",gridTemplateColumns:cols,gap:4,alignItems:"center",padding:"5px 0",textAlign:"center",fontSize:12,background:cur?col+"18":"transparent",borderLeft:cur?"2px solid " + col:"2px solid transparent",borderBottom:"1px solid " + C.border}}>
              <div style={{color:cur?col:C.muted,fontWeight:cur?700:400}}>{cur?"▶":""}{b.level}</div>
              <div style={{color:cur?C.text:C.muted2}}>{b.sb}</div>
              <div style={{color:cur?C.text:C.muted2}}>{b.bb}</div>
              <div style={{color:b.ante>0?C.red:C.border}}>{b.ante>0?b.ante:"-"}</div>
              <div style={{color:C.muted}}>{b.mins}</div>
              <div style={{color:C.muted,fontSize:10}}>{b.time}</div>
            </div>
          );
        })}
      </div>
      {edit && (
        <div style={{display:"flex",gap:8,marginTop:8}}>
          <button onClick={()=>ins(levels.length-1)} style={{flex:1,background:"none",border:"1px dashed " + C.border,color:C.muted2,borderRadius:8,padding:"8px 0",cursor:"pointer",fontSize:12,fontFamily:"inherit"}}>+ Afegir nivell al final</button>
          <button onClick={addBreak} style={{flex:1,background:"none",border:"1px dashed " + C.border,color:C.green,borderRadius:8,padding:"8px 0",cursor:"pointer",fontSize:12,fontFamily:"inherit"}}>+ Descans</button>
        </div>
      )}
    </div>
  );
}

// ======================= MAIN EVENT II - CHRISTMAS EDITION =======================
// spec: [minuts, sb, bb] o ["B", minuts] (descans)
const EV_ID = "me2";
const EV_NAME = "MAIN EVENT II";
const EV_SUB = "Christmas Edition";
const EV_SLOTS = [
  {id:"sat", kind:"sat", name:"Satel.lit Classificatori", short:"Satel.lit", emoji:"🎟", color:"#16a34a", time:"15:00 - 17:00", startH:15,
   buyIn:3, rebuyCost:3, chips:1000, maxT:9, lateLvl:6, tableFeePct:0,
   desc:"3 EUR - recompra 3 EUR fins al nivell 6 - 1 tiquet per cada 10 EUR de pot",
   spec:[[15,10,20],[15,20,40],[12,30,60],[12,50,100],[10,75,150],[10,100,200],[8,150,300],[7,200,400],[6,300,600],[6,500,1000],[4,750,1500],[3,1000,2000],[3,1500,3000],[3,2500,5000]]},
  {id:"aiof", kind:"std", name:"All-In or Fold (6-MAX)", short:"All-In or Fold", emoji:"⚡", color:"#ea580c", time:"17:30 - 18:30", startH:17.5,
   buyIn:2, rebuyCost:2, chips:500, maxT:6, lateLvl:6, tableFeePct:0,
   desc:"2 EUR - recompra 2 EUR fins al nivell 6 - 500 fitxes",
   spec:[[6,10,20],[6,20,40],[6,25,50],[6,30,60],[6,40,80],[6,50,100],[6,150,300],[6,250,500],[4,400,800],[4,500,1000],[4,750,1500],[2,1000,2000],[2,1500,3000],[2,2500,5000]]},
  {id:"hu", kind:"hu", name:"Heads-Up Eliminatori", short:"Heads-Up", emoji:"🥊", color:"#7c3aed", time:"19:00 - 20:30", startH:19,
   buyIn:5, rebuyCost:0, chips:500, maxT:2, lateLvl:0, tableFeePct:0,
   desc:"5 EUR - 500 fitxes - sense recompres - quadre eliminatori - premia 1r, 2n i 3r",
   spec:[[2,10,20],[2,15,30],[2,25,50],[2,50,100],[2,75,150],[2,100,200],[2,150,300]]},
  {id:"main", kind:"std", name:"Main Event (9-MAX)", short:"Main Event", emoji:"🏆", color:"#dc2626", time:"des de les 21:00", startH:21,
   buyIn:10, rebuyCost:10, chips:1500, maxT:9, lateLvl:6, tableFeePct:0, trophy:20,
   desc:"10 EUR o tiquet - recompra 10 EUR fins al nivell 6 - tot el pot va als premis",
   spec:[[20,5,10],[20,10,20],[20,15,30],["B",10],[20,25,50],[20,40,80],[20,50,100],["B",10],[20,75,150],[20,100,200],[18,200,400],[18,250,500],[18,400,800],[16,500,1000],["B",30],[16,750,1500],[16,1000,2000],[14,1500,3000],[14,2000,4000],[14,2500,5000],[12,4000,8000],[12,5000,10000],[12,10000,20000]]},
];
const evSlotOf = id => EV_SLOTS.find(x => x.id === id);
function evBlinds(slot) {
  return recalcBlinds(slot.spec.map(x => x[0] === "B" ? {brk:true, sb:0, bb:0, ante:0, mins:x[1]} : {sb:x[1], bb:x[2], ante:0, mins:x[0]}), slot.startH);
}
function evFreezeIdx(blinds, lateLvl) {
  if(!lateLvl) return -1;
  return blinds.findIndex(b => !b.brk && b.level === lateLvl);
}
function playerSpent(p, s) {
  const rc = s.rebuyCost != null ? s.rebuyCost : s.buyIn;
  return (p.ticket ? 0 : s.buyIn) + (p.rebuys || 0) * rc;
}
// Diners d'una sessio: efectiu aportat, taula de poquer (% de les recompres), desperfectes, premis
function sessionMoney(s) {
  const pl = s.players || [];
  const entries = pl.reduce((a, p) => a + 1 + (p.rebuys || 0), 0);
  const rc = s.rebuyCost != null ? s.rebuyCost : s.buyIn;
  const cashIn = pl.reduce((a, p) => a + playerSpent(p, s), 0) + (s.extraPot || 0);
  const rebuysN = pl.reduce((a, p) => a + (p.rebuys || 0), 0);
  const fee = Math.round(rebuysN * rc * (s.tableFeePct || 0));
  const trophy = Math.min(Math.max(Math.round(s.trophy || 0), 0), Math.max(0, cashIn - fee));
  const pot = Math.round((cashIn - fee - trophy) * (1 - (s.bountyR || 0)));
  const dmg = Math.min(Math.max(Math.round(num(s.damages)), 0), pot);
  const net = pot - dmg;
  const np = s.fixedNp || paidByEntries(entries);
  return {entries, cashIn, fee, trophy, pot, dmg, net, np, prizes: prizeList(net, np, s.splits || null)};
}
// Seient per a un jugador que s'inscriu tard: la taula amb menys gent que tingui lloc
function seatPlayer(tables, p, maxT) {
  const nt = (tables || []).map(t => ({...t, seats: t.seats.slice()}));
  let best = null;
  nt.forEach(t => { if(t.seats.length < maxT && (!best || t.seats.length < best.seats.length)) best = t; });
  const seat = {id: p.id, name: p.name, emoji: p.emoji};
  if(best) best.seats.push(seat);
  else nt.push({id: nt.reduce((a, t) => Math.max(a, t.id), 0) + 1, seats: [seat]});
  return nt;
}
function newEvPlayer(pp, s) {
  return {id: pp.id, name: pp.name, emoji: pp.emoji, active: true, rebuys: 0, bounty: 0, cashed: 0, buyIn: s.buyIn, pendingR: false, ticket: false};
}
function createEvSession(slot) {
  const blinds = evBlinds(slot);
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: Date.now(), name: EV_NAME + " - " + slot.short, date: today,
    fmtId: "normal", fmtLabel: slot.short, fmtEmoji: slot.emoji, fmtColor: slot.color,
    buyIn: slot.buyIn, rebuyCost: slot.rebuyCost, tableFeePct: slot.tableFeePct, trophy: slot.trophy || 0, extraPot: 0, chips: slot.chips,
    bountyR: 0, bPH: 0, bountyPoolTotal: 0, mystPool: [], prizes: null, prizesOut: false,
    maxT: slot.maxT, freeze: slot.lateLvl > 0, freezeLvl: 99, freezeIdx: evFreezeIdx(blinds, slot.lateLvl), lateLvl: slot.lateLvl,
    players: [], tables: [], blinds, curLvl: 0, timeLeft: blinds[0].mins * 60, running: false, rebuyOpen: true, killFeed: [],
    hostName: "", damages: "", foodTotal: "", foodPayer: "", ts: Date.now(), startH: slot.startH,
    evId: EV_ID, evSlot: slot.id, kind: slot.kind, bracket: null,
  };
}
// Els qualificats del satel.lit entren al Main Event amb tiquet i el pot del satel.lit s'afegeix al pot del Main Event
function applyTickets(s, meta) {
  if(!meta || !meta.tickets || !meta.tickets.length || s.ticketsApplied) return s;
  let pl = s.players.slice(); let tb = s.tables || [];
  meta.tickets.forEach(t => {
    const ex = pl.findIndex(p => p.id === t.id);
    if(ex >= 0) { pl[ex] = {...pl[ex], ticket: true}; return; }
    const np = {id: t.id, name: t.name, emoji: t.emoji, active: true, rebuys: 0, bounty: 0, cashed: 0, buyIn: s.buyIn, pendingR: false, ticket: true};
    pl.push(np); tb = seatPlayer(tb, np, s.maxT || 9);
  });
  return {...s, players: pl, tables: tb, extraPot: (meta.satPot || 0), ticketsApplied: true};
}

// ---- Heads-Up: quadre eliminatori -------------------------------------------------------------------------------
function huBuild(players) {
  const n = players.length;
  let size = 2; while(size < n) size *= 2;
  const byes = size - n; const mc = size / 2;
  const sh = players.slice().sort(() => Math.random() - 0.5);
  const idx = Array.from({length: mc}, (_, i) => i).sort(() => Math.random() - 0.5);
  const byeSet = {}; for(let k = 0; k < byes; k++) byeSet[idx[k]] = true;
  const r1 = []; let pi = 0;
  for(let m = 0; m < mc; m++) {
    const a = sh[pi++] || null;
    const isBye = !!byeSet[m];
    const b = isBye ? null : (sh[pi++] || null);
    r1.push({a: a ? a.id : null, b: b ? b.id : null, w: isBye && a ? a.id : null, bye: isBye});
  }
  const rounds = [r1];
  for(let c = mc / 2; c >= 1; c = c / 2) rounds.push(Array.from({length: c}, () => ({a: null, b: null, w: null, bye: false})));
  return huPropagate({rounds: rounds, third: null});
}
function huLoser(m) { return (m && m.w && m.a && m.b) ? (m.a === m.w ? m.b : m.a) : null; }
function huPropagate(br) {
  const rounds = br.rounds.map(r => r.map(m => ({...m})));
  for(let r = 0; r < rounds.length - 1; r++) {
    rounds[r].forEach((m, i) => {
      const nx = rounds[r + 1][Math.floor(i / 2)];
      if(i % 2 === 0) nx.a = m.w || null; else nx.b = m.w || null;
      if(nx.w && nx.w !== nx.a && nx.w !== nx.b) nx.w = null;
    });
  }
  let third = br.third;
  if(rounds.length >= 2) {
    const semis = rounds[rounds.length - 2];
    const l0 = huLoser(semis[0]), l1 = huLoser(semis[1]);
    if(l0 && l1) third = {a: l0, b: l1, w: (third && (third.w === l0 || third.w === l1)) ? third.w : null};
    else third = null;
  }
  return {rounds: rounds, third: third};
}
function huSetWinner(br, ri, mi, wid) {
  const rounds = br.rounds.map(r => r.map(m => ({...m})));
  let third = br.third ? {...br.third} : null;
  if(ri === "third") { if(third) third.w = wid; }
  else rounds[ri][mi].w = wid;
  return huPropagate({rounds: rounds, third: third});
}
function huRoundName(br, ri) {
  const left = br.rounds.length - ri;
  if(left === 1) return "Final";
  if(left === 2) return "Semifinals";
  if(left === 3) return "Quarts de final";
  return "Ronda " + (ri + 1);
}
function huFinished(br) {
  if(!br) return false;
  const fin = br.rounds[br.rounds.length - 1][0];
  if(!fin.w) return false;
  if(br.rounds.length >= 2) return !!(br.third && br.third.w);
  return true;
}
function huCurrentRound(br) {
  if(!br) return 0;
  for(let r = 0; r < br.rounds.length; r++) {
    if(br.rounds[r].some(m => m.a && m.b && !m.w)) return r;
  }
  return br.rounds.length - 1;
}

// ---- Quadre eliminatori visual (columnes per ronda amb connectors) ---------------------------------------------
function BracketView({br, players, baseH, fs, canEdit, onWin, light}) {
  const T = light
    ? {ink:"#111827", mute:"#6b7280", line:"#9ca3af", box:"#f8fafc", boxLine:"#d1d5db", win:"#15803d", head:"#b91c1c"}
    : {ink:C.text, mute:C.muted, line:C.muted, box:C.bg2, boxLine:C.border, win:C.green, head:C.gold};
  const nameOf = id => { const p = players.find(x => x.id === id); return p ? p.name : ""; };
  const rounds = br.rounds;
  const rowH = Math.max(14, Math.floor(baseH * 0.36));
  const colW = Math.max(110, Math.round(fs * 11));
  return (
    <div style={{display:"flex",alignItems:"flex-start",overflowX:"auto",paddingBottom:6}}>
      {rounds.map((r, ri) => {
        const h = baseH * Math.pow(2, ri);
        return (
          <div key={ri} style={{display:"flex",flexDirection:"column",width:colW,marginRight:28,flexShrink:0}}>
            <div style={{fontSize:Math.max(9, fs - 3),letterSpacing:1,fontWeight:800,color:T.head,textTransform:"uppercase",marginBottom:4,whiteSpace:"nowrap"}}>{huRoundName(br, ri)}</div>
            {r.map((m, mi) => (
              <div key={mi} style={{height:h,position:"relative",display:"flex",alignItems:"center"}}>
                {ri > 0 && <div style={{position:"absolute",left:-14,top:"50%",width:14,height:1,background:T.line}} />}
                <div style={{width:"100%",background:T.box,border:"1px solid " + T.boxLine,borderRadius:8,overflow:"hidden"}}>
                  {[m.a, m.b].map((id, k) => {
                    const won = !!m.w && m.w === id; const lost = !!m.w && m.w !== id;
                    return (
                      <div key={k} style={{height:rowH,display:"flex",alignItems:"center",gap:4,padding:"0 6px",borderTop:k === 1 ? "1px solid " + T.boxLine : "none"}}>
                        <span style={{flex:1,minWidth:0,fontSize:fs,fontWeight:won ? 800 : 600,color:won ? T.win : (lost ? T.mute : T.ink),textDecoration:lost ? "line-through" : "none",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{id ? nameOf(id) : (m.bye && k === 1 ? "BYE" : "")}</span>
                        {canEdit && id && m.a && m.b && !m.w && <button onClick={()=>onWin(ri, mi, id)} style={{background:T.win,color:"#fff",border:"none",borderRadius:5,fontSize:Math.max(9, fs - 3),padding:"2px 6px",cursor:"pointer",fontWeight:700}}>✓</button>}
                        {canEdit && won && !m.bye && <button onClick={()=>onWin(ri, mi, null)} style={{background:"none",border:"none",color:T.mute,fontSize:Math.max(9, fs - 3),cursor:"pointer"}}>↺</button>}
                      </div>
                    );
                  })}
                </div>
                {ri < rounds.length - 1 && <div style={{position:"absolute",right:-14,top:"50%",width:14,height:1,background:T.line}} />}
                {ri < rounds.length - 1 && <div style={{position:"absolute",right:-14,top:mi % 2 === 0 ? "50%" : 0,width:1,height:"50%",background:T.line}} />}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ---- Pantalla de retransmissio: fons blanc, fixa (sense scroll), pensada per a una tele -----------------------------
function TvDisplay({s, evName, onClose}) {
  const [now, setNow] = useState(Date.now());
  const [fsOn, setFsOn] = useState(false);
  const [fsMsg, setFsMsg] = useState(null);
  const rootRef = useRef(null);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    const f = () => setFsOn(!!(document.fullscreenElement || document.webkitFullscreenElement));
    document.addEventListener("fullscreenchange", f); document.addEventListener("webkitfullscreenchange", f);
    return () => { document.removeEventListener("fullscreenchange", f); document.removeEventListener("webkitfullscreenchange", f); };
  }, []);
  const noFs = "Aquest navegador no permet la pantalla completa dins d'aquesta pagina. Prova F11 (ordinador) o obre l'app en una pestanya propia.";
  const toggleFs = () => {
    try {
      const d = document;
      if(d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
      const el = rootRef.current || d.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if(!req) { setFsMsg(noFs); return; }
      const pr = req.call(el);
      if(pr && pr.catch) pr.catch(() => setFsMsg(noFs));
    } catch(e) { setFsMsg(noFs); }
  };
  const T = {bg:"#050b1f", ink:"#f5f1e0", mute:"#9fd8ee", line:"#1d3a8a", card:"#0a1433", red:"#60a5fa", green:"#4ade80", gold:"#f5e6a8"};
  const W = (typeof window !== "undefined" && window.innerWidth) || 1280;
  const H = (typeof window !== "undefined" && window.innerHeight) || 720;
  const land = W >= H * 1.15;
  const root = {position:"fixed",top:0,left:0,right:0,bottom:0,overflow:"hidden",background:T.bg,color:T.ink,zIndex:1000,fontFamily:"-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif",boxSizing:"border-box",padding:Math.round(Math.min(W, H) * 0.025),display:"flex",flexDirection:"column"};
  if(!s) return <div ref={rootRef} style={{...root,alignItems:"center",justifyContent:"center",fontSize:24}}>Torneig no iniciat<button onClick={onClose} style={{marginTop:16,padding:"8px 16px",fontSize:16}}>Tancar</button></div>;
  let cl = s;
  if(s.running && s.ts && s.blinds) {
    const el = Math.floor((now - s.ts) / 1000);
    if(el > 0) cl = advanceClock(s, el).s;
  }
  const money = sessionMoney(s);
  const players = s.players || [];
  const total = players.length;
  const active = s.kind === "hu" ? total : players.filter(p => p.active && !p.pendingR).length;
  const bl = cl.blinds[Math.min(cl.curLvl, cl.blinds.length - 1)];
  const nx = cl.blinds[cl.curLvl + 1];
  let toBreak = null;
  if(!bl.brk) {
    let acc = cl.timeLeft;
    for(let i = cl.curLvl + 1; i < cl.blinds.length; i++) { if(cl.blinds[i].brk) { toBreak = acc; break; } acc += cl.blinds[i].mins * 60; }
  }
  const avg = (s.chips && active > 0 && s.kind !== "hu") ? Math.round((s.chips * money.entries) / active) : 0;
  const tables = (s.tables || []).filter(t => t.seats.length > 0).length;
  const lateTxt = s.rebuyOpen ? (s.lateLvl ? "Registre obert fins al final del nivell " + s.lateLvl : "Registre obert") : "Registre tancat";
  const isSat = s.kind === "sat"; const isHu = s.kind === "hu";
  const tickets = Math.floor(money.cashIn / 10);
  const hm = isHu ? sessionMoney({...s, fixedNp:3, splits:[0.5, 0.3, 0.2]}) : money;
  const prizes = hm.prizes;
  const nP = prizes.length;
  const rowsP = nP > 6 ? Math.ceil(nP / 2) : nP;
  const availP = land ? H * 0.5 : H * 0.22;
  const fP = Math.max(12, Math.min(H * 0.05, availP / (rowsP * 1.55)));
  const lab = {fontSize:Math.max(10, H * 0.02),letterSpacing:3,fontWeight:700,color:T.mute,textTransform:"uppercase",marginBottom:4};
  const box = {background:T.card,border:"1px solid " + T.line,borderRadius:16,padding:Math.round(H * 0.018) + "px " + Math.round(H * 0.026) + "px",overflow:"hidden",minHeight:0};
  const clockPx = Math.round(Math.min(land ? H * 0.34 : H * 0.17, W * (land ? 0.17 : 0.22)));
  const blindPx = Math.round(Math.min(land ? H * 0.15 : H * 0.085, W * (land ? 0.085 : 0.12)));
  const bigNum = Math.round(Math.min(H * 0.1, W * 0.07));
  const hdr = Math.round(Math.min(H * 0.05, W * 0.035));
  const tmv = (s.tableMoves && !s.tableMoves.dismissed && (now - s.tableMoves.ts) < 300000) ? s.tableMoves : null;
  return (
    <div ref={rootRef} style={root}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,borderBottom:"4px solid " + T.red,paddingBottom:Math.round(H * 0.012),marginBottom:Math.round(H * 0.016),flexShrink:0}}>
        <div style={{minWidth:0}}>
          <div style={{fontSize:Math.max(10, H * 0.02),letterSpacing:4,fontWeight:800,color:T.red}}>{evName || "FPAP"}</div>
          <div style={{fontSize:hdr,fontWeight:900,lineHeight:1.1,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.fmtLabel || s.name}</div>
        </div>
        <div style={{textAlign:"right",flexShrink:0}}>
          <div style={{fontSize:hdr,fontWeight:800,fontFamily:"ui-monospace,Menlo,monospace"}}>{new Date(now).toTimeString().slice(0,5)}</div>
          <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}>
            <button onClick={toggleFs} style={{background:T.card,border:"1px solid " + T.line,borderRadius:8,padding:"3px 9px",cursor:"pointer",fontSize:11,color:T.mute}}>{fsOn ? "Sortir de pantalla completa" : "Pantalla completa"}</button>
            <button onClick={onClose} style={{background:T.card,border:"1px solid " + T.line,borderRadius:8,padding:"3px 9px",cursor:"pointer",fontSize:11,color:T.mute}}>Tancar</button>
          </div>
        </div>
      </div>
      {fsMsg && <div style={{fontSize:11,color:T.red,marginBottom:6,flexShrink:0}}>{fsMsg}</div>}
      {tmv && (
        <div style={{flexShrink:0,background:"#fef3c7",border:"2px solid #f59e0b",borderRadius:12,padding:"6px 12px",marginBottom:Math.round(H * 0.014),fontSize:Math.max(12, H * 0.028),fontWeight:700,color:"#92400e"}}>
          MOVIMENT DE TAULES{tmv.msg ? " (" + tmv.msg + ")" : ""}: {tmv.moves.map(m => m.name + " a la Taula " + m.to).join("   |   ")}{tmv.broken.length ? "   |   Es desfa la Taula " + tmv.broken.join(", ") : ""}{tmv.moves.length === 0 && tmv.broken.length === 0 ? " cap canvi" : ""}
        </div>
      )}

      <div style={{flex:1,minHeight:0,display:"grid",gap:Math.round(H * 0.02),gridTemplateColumns:land ? (isHu ? "1fr" : "1.5fr 1fr") : "1fr",gridTemplateRows:land ? "1fr" : (isHu ? "auto 1fr" : "auto 1fr")}}>
        <div style={{...box,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",textAlign:"center",...(isHu ? {flexDirection:"row",gap:Math.round(W * 0.03),justifyContent:"center",padding:Math.round(H * 0.012) + "px"} : {})}}>
          <div>
            <div style={lab}>{isHu ? (s.bracket ? huRoundName(s.bracket, huCurrentRound(s.bracket)) : "Inscripcio oberta") : (bl.brk ? "Descans" : "Nivell " + bl.level + " de " + cl.blinds.filter(b => !b.brk).length)}</div>
            <div style={{fontSize:isHu ? Math.round(clockPx * 0.5) : clockPx,fontWeight:900,lineHeight:1,letterSpacing:2,fontFamily:"ui-monospace,Menlo,monospace",color:bl.brk ? T.green : (cl.timeLeft < 60 ? T.red : T.ink)}}>{fmt_t(cl.timeLeft)}</div>
            {!s.running && <div style={{fontSize:Math.max(12, H * 0.025),color:T.gold,fontWeight:800}}>ATURAT</div>}
          </div>
          <div>
            <div style={{fontSize:isHu ? Math.round(blindPx * 0.6) : blindPx,fontWeight:900,lineHeight:1.1,marginTop:isHu ? 0 : Math.round(H * 0.012)}}>{bl.brk ? "DESCANS" : bl.sb + " / " + bl.bb}</div>
            {!bl.brk && bl.ante > 0 && <div style={{fontSize:Math.max(12, H * 0.032),color:T.mute}}>Ante {bl.ante}</div>}
            <div style={{fontSize:Math.max(12, H * (isHu ? 0.024 : 0.032)),color:T.mute,marginTop:4}}>
              {nx ? (nx.brk ? "Proper: DESCANS de " + nx.mins + " min" : "Proper: " + nx.sb + " / " + nx.bb + (nx.ante > 0 ? " (ante " + nx.ante + ")" : "")) : "Ultim nivell"}
            </div>
            {toBreak != null && <div style={{fontSize:Math.max(12, H * 0.028),color:T.green,fontWeight:700,marginTop:2}}>Descans d'aqui a {fmt_t(toBreak)}</div>}
          </div>
        </div>

        {isHu ? (
          <div style={{...box,display:"flex",flexDirection:"column",minHeight:0}}>
            <div style={{display:"flex",gap:Math.round(W * 0.03),alignItems:"baseline",flexWrap:"wrap",marginBottom:6}}>
              <div style={lab}>{s.bracket ? "Quadre eliminatori" : "Jugadors inscrits"}</div>
              <div style={{fontSize:Math.max(12, H * 0.03),color:T.mute}}>{total} jugadors - premis {prizes.map(p => p + " EUR").join(" / ")}</div>
            </div>
            {s.bracket ? (
              <div style={{flex:1,minHeight:0,overflow:"hidden"}}>
                <BracketView br={s.bracket} players={players} light={true} fs={Math.max(10, Math.round(Math.min(H * 0.026, W * 0.014)))} baseH={Math.max(26, Math.floor((H * 0.5) / s.bracket.rounds[0].length))} />
                {s.bracket.third && <div style={{fontSize:Math.max(11, H * 0.026),color:T.mute,marginTop:4}}>3r lloc: {(players.find(p => p.id === s.bracket.third.a) || {}).name} - {(players.find(p => p.id === s.bracket.third.b) || {}).name}{s.bracket.third.w ? "  (guanya " + (players.find(p => p.id === s.bracket.third.w) || {}).name + ")" : ""}</div>}
              </div>
            ) : (
              <div style={{fontSize:Math.max(14, H * 0.04),lineHeight:1.5}}>{players.map(p => p.name).join("  -  ") || "Encara no hi ha ningu inscrit"}</div>
            )}
          </div>
        ) : (
          <div style={{display:"grid",gap:Math.round(H * 0.016),gridTemplateColumns:"1fr",gridTemplateRows:"auto auto 1fr",minHeight:0}}>
            <div style={{...box,borderTop:"3px solid #2563eb",borderBottom:"3px solid #2563eb",borderRadius:0}}>
              <div style={{display:"flex",justifyContent:"space-between",gap:12}}>
                <div><div style={lab}>Jugadors</div><div style={{fontSize:bigNum,fontWeight:900,lineHeight:1.05}}>{active}<span style={{fontSize:"0.55em",color:T.mute}}> / {total}</span></div></div>
                <div><div style={lab}>Entrades</div><div style={{fontSize:bigNum,fontWeight:900,lineHeight:1.05}}>{money.entries}</div></div>
                <div><div style={lab}>Recompres</div><div style={{fontSize:bigNum,fontWeight:900,lineHeight:1.05}}>{Math.max(0, money.entries - total)}</div></div>
              </div>
              <div style={{fontSize:Math.max(11, H * 0.024),color:T.mute,marginTop:4}}>{tables} {tables === 1 ? "taula" : "taules"}{avg ? " - stack mitja " + avg : ""} - <span style={{color:s.rebuyOpen ? T.green : T.red,fontWeight:700}}>{lateTxt}</span></div>
              {!isSat && !s.rebuyOpen && active === money.np + 1 && <div style={{fontSize:Math.max(14, H * 0.034),fontWeight:900,color:T.gold}}>BOMBOLLA</div>}
            </div>
            <div style={{...box,display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:10}}>
              <div style={{...lab,marginBottom:0}}>{isSat ? "Pot del satel.lit" : "Pot de premis"}</div>
              <div style={{fontSize:bigNum,fontWeight:900,lineHeight:1.05,color:"#bfe9f7"}}>{isSat ? money.cashIn : money.net}<span style={{fontSize:"0.45em"}}> EUR</span></div>
            </div>
            {isSat ? (
              <div style={box}>
                {s.extraPot > 0 && <div style={{fontSize:Math.max(11, H * 0.024),color:T.mute}}>Inclou {s.extraPot} EUR del satel.lit</div>}
                <div style={{fontSize:Math.max(14, H * 0.045),fontWeight:800,color:T.green}}>{tickets} {tickets === 1 ? "tiquet" : "tiquets"} pel Main Event</div>
                <div style={{fontSize:Math.max(11, H * 0.022),color:T.mute}}>{tickets > 0 ? "Acaba quan en quedin " + tickets : "Calen 10 EUR de pot per al primer tiquet"}</div>
              </div>
            ) : (
              <div style={{...box,padding:"0 " + Math.round(H * 0.026) + "px"}}>
                <div style={{columnCount:nP > 6 ? 2 : 1,columnGap:Math.round(W * 0.02)}}>
                  {prizes.map((p, i) => (
                    <div key={i} style={{display:"flex",justifyContent:"space-between",fontSize:fP,fontWeight:900,lineHeight:1.45,breakInside:"avoid",borderBottom:"2px solid #1d4ed8"}}>
                      <span>{(i + 1) + (i === 0 ? "r" : i === 1 ? "n" : i === 2 ? "r" : "e")}</span><span style={{color:T.gold}}>{p} EUR</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Taules despres d'una eliminacio: es desfan les taules que sobren, s'equilibra i es calculen els moviments nets
function rebalanceFull(tables, removedIds, maxT, noMerge) {
  const ids = Array.isArray(removedIds) ? removedIds : [removedIds];
  const before = (tables || []).map(t => ({...t, seats: t.seats.filter(s => ids.indexOf(s.id) < 0)})).filter(t => t.seats.length > 0);
  let t = before.map(x => ({...x, seats: x.seats.slice()}));
  const cap = maxT || 9;
  const total = () => t.reduce((a, x) => a + x.seats.length, 0);
  while(!noMerge && t.length > 1 && t.length > Math.ceil(total() / cap)) {
    const small = t.reduce((a, b) => a.seats.length <= b.seats.length ? a : b);
    const rest = t.filter(x => x.id !== small.id);
    small.seats.forEach(sp => {
      let target = null;
      rest.forEach(x => { if(x.seats.length < cap && (!target || x.seats.length < target.seats.length)) target = x; });
      if(!target) target = rest[0];
      target.seats.push(sp);
    });
    t = rest;
  }
  let guard = 0;
  while(t.length > 1 && guard++ < 100) {
    let mx = t[0], mn = t[0];
    t.forEach(x => { if(x.seats.length > mx.seats.length) mx = x; if(x.seats.length < mn.seats.length) mn = x; });
    if(mx.seats.length - mn.seats.length <= 1) break;
    mn.seats.push(mx.seats.pop());
  }
  const where = {};
  before.forEach(x => x.seats.forEach(sp => { where[sp.id] = x.id; }));
  const moves = [];
  t.forEach(x => x.seats.forEach((sp, i) => {
    if(where[sp.id] !== undefined && where[sp.id] !== x.id) moves.push({id: sp.id, name: sp.name, emoji: sp.emoji, from: where[sp.id], to: x.id, seat: i + 1});
  }));
  const broken = before.filter(x => !t.some(y => y.id === x.id)).map(x => x.id);
  return {tables: t, moves: moves, broken: broken};
}
// Politica: durant el joc nomes es mouen 1-2 jugadors; desfer taules s'espera al descans
const smartRebalance = (s, tables, ids) => {
  const bl = s.blinds && s.blinds[s.curLvl];
  const full = rebalanceFull(tables, ids, s.maxT);
  if((bl && bl.brk) || (full.broken.length === 0 && full.moves.length <= 2)) return {...full, pending:false};
  const light = rebalanceFull(tables, ids, s.maxT, true);
  return {...light, pending:full.broken.length > 0 || full.moves.length > 2};
};
const isBreakNow = (s) => !!(s.blinds && s.blinds[s.curLvl] && s.blinds[s.curLvl].brk);
const needMerge = (s) => {
  if(!s || s.kind === "hu" || !s.tables) return false;
  const act = (s.players || []).filter(p => p.active && !p.pendingR).length;
  const nt = s.tables.filter(t => t.seats.length > 0).length;
  return nt > 1 && nt > Math.ceil(act / (s.maxT || 9));
};
const PEND_TXT = " - es desfaran taules al proper descans";
// Avis de moviments de taules (es veu a la sessio fins que l'admin diu "Entesos")
function TableMovesCard({tm, canEdit, onClose}) {
  return (
    <div style={{background:C.gold+"18",border:"2px solid " + C.gold,borderRadius:14,padding:"12px 14px",marginBottom:12}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:6}}>
        <div style={{fontWeight:800,fontSize:14,color:C.gold}}>🔀 Moviments de taules</div>
        {canEdit && <button onClick={onClose} style={{background:C.gold,color:"#000",border:"none",borderRadius:8,padding:"5px 12px",cursor:"pointer",fontWeight:800,fontSize:12,fontFamily:"inherit"}}>Entesos</button>}
      </div>
      {tm.msg && <div style={{fontSize:12,color:C.muted2,marginBottom:6}}>{tm.msg}</div>}
      {tm.moves.map(m => (
        <div key={m.id} style={{fontSize:14,padding:"3px 0"}}>{m.emoji} <strong>{m.name}</strong> passa de la <strong>Taula {m.from}</strong> a la <strong style={{color:C.green}}>Taula {m.to}</strong> (seient {m.seat})</div>
      ))}
      {tm.broken.map(id => <div key={"b" + id} style={{fontSize:13,color:C.red,fontWeight:700,padding:"3px 0"}}>La Taula {id} es desfa</div>)}
      {tm.moves.length === 0 && tm.broken.length === 0 && <div style={{fontSize:12,color:C.muted2}}>Sense moviments: les taules queden equilibrades.</div>}
    </div>
  );
}

function drawTables(players, maxT) {
  const sh = [...players].sort(() => Math.random() - .5);
  const n = Math.max(1, Math.ceil(sh.length / maxT));
  const t = Array.from({length:n}, (_,i) => ({id:i+1, seats:[]}));
  sh.forEach((p,i) => t[i % n].seats.push(p));
  return t;
}
function rebalance(tables, removedId) {
  let t = tables.map(tt => ({...tt, seats: tt.seats.filter(s => s.id !== removedId)})).filter(tt => tt.seats.length > 0);
  if(t.length <= 1) return t;
  const mx = t.reduce((a,b) => a.seats.length > b.seats.length ? a : b);
  const mn = t.reduce((a,b) => a.seats.length < b.seats.length ? a : b);
  if(mx.seats.length - mn.seats.length <= 1) return t;
  const mv = mx.seats[mx.seats.length-1];
  return t.map(tt => {
    if(tt.id === mx.id) return {...tt, seats: tt.seats.filter(s => s.id !== mv.id)};
    if(tt.id === mn.id) return {...tt, seats: [...tt.seats, mv]};
    return tt;
  });
}
// --- Settlement ---------------------------------------------------------------
function settle(players, finalists, prizes, fmt, extras) {
  const ex = extras || {};
  const net = {}, earned = {}, food = {};
  players.forEach(p => {
    net[p.name] = -(p.spent != null ? p.spent : (1 + (p.rebuys || 0)) * (p.buyIn || 0));
    earned[p.name] = 0; food[p.name] = 0;
  });
  finalists.forEach((f, i) => {
    if(prizes[i]) { net[f.name] = f2((net[f.name] || 0) + prizes[i]); earned[f.name] = f2((earned[f.name] || 0) + prizes[i]); }
  });
  if(fmt.bounty) {
    players.forEach(p => { net[p.name] = f2((net[p.name] || 0) + (p.cashed || 0)); earned[p.name] = f2((earned[p.name] || 0) + (p.cashed || 0)); });
  }
  // Art. 1: despeses de menjar i beguda. L'amfitrio en queda exempt.
  const ft = Math.round(num(ex.foodTotal));
  if(ft > 0 && ex.foodPayer && net[ex.foodPayer] !== undefined) {
    const sharers = players.filter(p => p.name !== ex.host && (!ex.foodContrib || ex.foodContrib.indexOf(p.name) >= 0));
    if(sharers.length > 0) {
      const base = Math.floor(ft / sharers.length);
      const rem = ft - base * sharers.length;
      sharers.forEach((p, i) => {
        const sh = base + (i < rem ? 1 : 0);
        net[p.name] = f2(net[p.name] - sh); food[p.name] = f2(food[p.name] - sh);
      });
      net[ex.foodPayer] = f2(net[ex.foodPayer] + ft); food[ex.foodPayer] = f2(food[ex.foodPayer] + ft);
    }
  }
  // Art. 2: els desperfectes surten del pot; es paguen a qui assumeix la reparacio
  const dmg = Math.round(num(ex.damages));
  if(dmg > 0) net["Desperfectes"] = f2(dmg);
  if(ex.extra) Object.keys(ex.extra).forEach(n => { if(net[n] !== undefined && ex.extra[n]) { net[n] = f2(net[n] + ex.extra[n]); earned[n] = f2((earned[n] || 0) + ex.extra[n]); } });
  if(ex.keep > 0) net["Pot comu"] = f2(ex.keep);
  if(ex.fee > 0) net["Taula de poquer"] = f2(ex.fee);
  if(ex.trophy > 0) net["Trofeu de campio"] = f2(ex.trophy);
  const D = Object.entries(net).filter(([,v]) => v < -.01).map(([n,v]) => ({n,v})).sort((a,b) => a.v - b.v);
  const R = Object.entries(net).filter(([,v]) => v >  .01).map(([n,v]) => ({n,v})).sort((a,b) => b.v - a.v);
  const out = []; const d = D.map(x=>({...x})), r = R.map(x=>({...x})); let di=0, ri=0;
  while(di < d.length && ri < r.length) {
    const a = f2(Math.min(-d[di].v, r[ri].v));
    if(a > .01) out.push({from: d[di].n, to: r[ri].n, amount: a});
    d[di].v = f2(d[di].v + a); r[ri].v = f2(r[ri].v - a);
    if(Math.abs(d[di].v) < .01) di++;
    if(Math.abs(r[ri].v) < .01) ri++;
  }
  const summary = players.map(p => ({
    name: p.name, emoji: p.emoji,
    spent: f2(p.spent != null ? p.spent : (1 + (p.rebuys||0)) * (p.buyIn||0)),
    earned: f2(earned[p.name] || 0), food: f2(food[p.name] || 0), net: f2(net[p.name] || 0),
  }));
  return { transfers: out, summary };
}

// Tanca el periode de recompres (freezeout): els pendents queden eliminats
function applyCloseRebuys(s) {
  if(!s.rebuyOpen) return s;
  let pl = [...s.players];
  let nt = [...(s.tables || [])];
  let pos = pl.filter(p => p.active && !p.pendingR).length + pl.filter(p => p.pendingR).length;
  const gone = [];
  pl = pl.map(p => {
    if(!p.pendingR) return p;
    const u = {...p, active:false, pendingR:false, bounty:0, finishPos:pos};
    pos--;
    gone.push(p.id);
    return u;
  });
  let tm = s.tableMoves, moveLog = s.moveLog;
  if(gone.length > 0) {
    const rb = smartRebalance(s, nt, gone);
    nt = rb.tables;
    tm = {id: Date.now(), msg: "Registre tancat: " + gone.length + (gone.length === 1 ? " jugador pendent queda eliminat" : " jugadors pendents queden eliminats") + (rb.pending ? PEND_TXT : ""), moves: rb.moves, broken: rb.broken, ts: Date.now(), dismissed: false};
    moveLog = [tm, ...(s.moveLog || [])].slice(0, 12);
  }
  let mystPool = s.mystPool || [];
  if(s.fmtId === "mystery") mystPool = mystEnvelopes(s.bountyPoolTotal || 0, pl.filter(p => p.active).length);
  return {...s, players:pl, tables:nt, rebuyOpen:false, mystPool, tableMoves:tm, moveLog:moveLog};
}

// Fa avancar el rellotge de cegues 'elapsed' segons (compensa background / recarregues)
function advanceClock(s, elapsed) {
  let t = (s.timeLeft || 0) - elapsed; let lvl = Math.min(s.curLvl, s.blinds.length - 1); let leveled = false;
  while(t <= 0 && lvl < s.blinds.length - 1) { lvl++; t += s.blinds[lvl].mins * 60; leveled = true; }
  if(t <= 0) { t = s.blinds[lvl].mins * 60; leveled = true; }
  return {s:{...s, curLvl:lvl, timeLeft:t, ts:Date.now()}, leveled};
}

// --- Mystery envelopes --------------------------------------------------------
// Sobres en euros ENTERS: 1 sobre gran (molt per sobre de la resta), uns quants mitjans i la resta petits.
// Ex: 10 euros en 5 sobres = 5, 2, 1, 1, 1 | 20 euros en 8 sobres = 8, 3, 3, 2, 1, 1, 1, 1
function mystEnvelopes(pot, n) {
  pot = Math.round(pot);
  if(n <= 0 || pot <= 0) return [];
  if(n === 1) return [pot];
  let w;
  if(n === 2) w = [3, 1.6];
  else {
    const nMed = Math.max(1, Math.round((n - 1) * 0.3));
    w = [4].concat(Array(nMed).fill(1.6), Array(n - 1 - nMed).fill(0.6));
  }
  const tw = w.reduce((a, b) => a + b, 0);
  const raw = w.map(x => x / tw * pot);
  const minV = pot >= n ? 1 : 0;
  const arr = raw.map(x => Math.max(minV, Math.floor(x + 1e-9)));
  let diff = pot - arr.reduce((a, b) => a + b, 0);
  const ord = raw.map((x, i) => ({i: i, r: x - Math.floor(x + 1e-9)})).sort((a, b) => b.r - a.r || a.i - b.i);
  let k = 0;
  while(diff > 0) { arr[ord[k % ord.length].i] += 1; diff--; k++; }
  while(diff < 0) {
    const j = arr.indexOf(Math.max.apply(null, arr));
    if(arr[j] <= minV) break;
    arr[j] -= 1; diff++;
  }
  for(let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
  return arr;
}

// Targeta de pagaments en efectiu des del pot (component de modul)
function PayoutsCard({rec, onToggle, canEdit}) {
  const pays = rec.payouts || [];
  const paid = rec.paid || {};
  const sum = pays.reduce((a, p) => a + p.amount, 0);
  const left = pays.filter(p => !paid[p.name]).reduce((a, p) => a + p.amount, 0);
  const foodRows = (rec.summary || []).filter(p => (p.food || 0) < 0 && rec.foodPayer && p.name !== rec.foodPayer);
  return (
    <Card gold>
      <Label>💵 Pagaments del pot (efectiu)</Label>
      <div style={{fontSize:11,color:C.muted2,marginBottom:10,lineHeight:1.6}}>
        Al pot: <strong style={{color:C.gold}}>{rec.potCash}€</strong> ({rec.entries} entrades). Es paga a cada jugador el que li toca; ja no hi ha transferencies entre jugadors.
      </div>
      {pays.map((p, i) => {
        const done = !!paid[p.name];
        const parts = [];
        if(p.prize > 0) parts.push("premi " + p.prize + "€");
        if(p.bounty > 0) parts.push("bounties " + p.bounty + "€");
        if(p.extra > 0) parts.push("sobrant " + p.extra + "€");
        return (
          <div key={p.name} style={{display:"flex",alignItems:"center",gap:10,background:C.bg2,borderRadius:12,padding:"10px 12px",marginBottom:8,opacity:done?.5:1}}>
            <span style={{fontSize:22}}>{p.emoji || "🃏"}</span>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontWeight:700,fontSize:14}}>{p.name}</div>
              <div style={{fontSize:10,color:C.muted2}}>{parts.join(" + ")}</div>
              <div style={{fontSize:10,color:C.muted}}>{cashBreakdown(p.amount)}</div>
            </div>
            <strong style={{fontSize:20,color:C.gold}}>{p.amount}€</strong>
            {canEdit && <button onClick={()=>onToggle(rec.id, p.name)} style={{background:done?C.green+"33":C.bg3,color:done?C.green:C.muted2,border:"1px solid "+(done?C.green:C.border),borderRadius:8,padding:"6px 8px",cursor:"pointer",fontSize:11,fontWeight:700,fontFamily:"inherit"}}>{done?"✓ Pagat":"Pagar"}</button>}
          </div>
        );
      })}
      <div style={{fontSize:11,color:C.muted2,borderTop:"1px solid " + C.border,paddingTop:8,lineHeight:1.7}}>
        <div>Total a pagar: <strong>{sum}€</strong>{canEdit && left > 0 ? "  -  pendent: " + left + "€" : ""}</div>
        {(rec.damages || 0) > 0 && <div>Desperfectes (per a qui assumeix la reparacio): <strong>{rec.damages}€</strong></div>}
        {(rec.fee || 0) > 0 && <div>Taula de poquer: <strong>{rec.fee}€</strong></div>}
        {(rec.trophy || 0) > 0 && <div>Trofeu de campio (es compra amb el bote): <strong>{rec.trophy}€</strong></div>}
        {(rec.keep || 0) !== 0 && <div style={{color:C.gold}}>Queda al pot: {rec.keep}€ (bounties sense cobrar)</div>}
        <div style={{color:(sum + (rec.damages || 0) + (rec.fee || 0) + (rec.trophy || 0) + (rec.keep || 0)) === rec.potCash ? C.green : C.red}}>
          Comprovacio: {sum + (rec.damages || 0) + (rec.fee || 0) + (rec.trophy || 0) + (rec.keep || 0)}€ de {rec.potCash}€ al pot {(sum + (rec.damages || 0) + (rec.fee || 0) + (rec.trophy || 0) + (rec.keep || 0)) === rec.potCash ? "- quadra" : "- NO quadra"}
        </div>
      </div>
      {foodRows.length > 0 && (
        <div style={{marginTop:12,borderTop:"1px solid " + C.border,paddingTop:10}}>
          <Label>Menjar i beguda (a banda del pot)</Label>
          <div style={{fontSize:11,color:C.muted2,marginBottom:6}}>{rec.foodTotal}€ pagats per {rec.foodPayer}. Cada col.laborador li dona:</div>
          {foodRows.map(p => <div key={p.name} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"3px 0"}}><span>{p.name}</span><strong style={{color:C.gold}}>{Math.abs(p.food)}€</strong></div>)}
        </div>
      )}
    </Card>
  );
}

// --- UI Primitives ------------------------------------------------------------
const S = {
  card: {background:C.bg1, border:`1px solid ${C.border}`, borderRadius:14, padding:16, marginBottom:10},
  label: {color:C.muted2, fontSize:10, textTransform:"uppercase", letterSpacing:2, marginBottom:8, fontWeight:600},
  input: {background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", color:C.text, fontSize:14, outline:"none", width:"100%", boxSizing:"border-box", fontFamily:"inherit"},
};

function Btn({children, onClick, gold, danger, outline, small, full, disabled}) {
  const bg = disabled ? C.bg3 : danger ? "#7f1d1d" : gold ? C.gold : outline ? "transparent" : C.bg2;
  const col = disabled ? C.muted : danger ? "#fca5a5" : gold ? C.bg : outline ? C.gold : C.text;
  const bd = disabled ? C.border : danger ? C.red : gold ? C.gold : C.gold;
  return (
    <button
      onClick={disabled ? undefined : onClick}
      style={{
        background: bg, color: col, border: `1px solid ${bd}`,
        borderRadius: 10, fontWeight: 700, fontFamily: "inherit", cursor: disabled ? "default" : "pointer",
        padding: small ? "8px 14px" : full ? "15px" : "11px 20px",
        fontSize: small ? 12 : 14, width: full ? "100%" : "auto",
        opacity: disabled ? .5 : 1,
      }}
    >{children}</button>
  );
}

function Card({children, style, gold}) {
  return <div style={{...S.card, ...(gold ? {border:`1px solid ${C.goldD}`} : {}), ...style}}>{children}</div>;
}
function Label({children}) { return <div style={S.label}>{children}</div>; }
function Divider() { return <div style={{height:1, background:C.border, margin:"14px 0"}} />; }
function Badge({label, color}) {
  const col = color || C.gold;
  return <span style={{background:col+"22", color:col, border:`1px solid ${col}55`, borderRadius:6, padding:"2px 9px", fontSize:11, fontWeight:700, whiteSpace:"nowrap"}}>{label}</span>;
}

function Field({value, onChange, placeholder, type}) {
  const [v, setV] = useState(value || "");
  const ref = useRef(null);
  useEffect(() => { if(document.activeElement !== ref.current) setV(value || ""); }, [value]);
  return (
    <input ref={ref} value={v} type={type || "text"} placeholder={placeholder}
      onChange={e => { setV(e.target.value); onChange(e.target.value); }}
      style={S.input}
    />
  );
}

function Chips({opts, value, onChange, fmt: fmtFn, color}) {
  return (
    <div style={{display:"flex", gap:7, flexWrap:"wrap"}}>
      {opts.map(o => (
        <button key={o} onClick={() => onChange(o)} style={{
          background: value===o ? (color||C.gold) : C.bg2,
          color: value===o ? (color ? C.text : C.bg) : C.muted2,
          border: `1px solid ${value===o ? (color||C.gold) : C.border}`,
          borderRadius: 9, padding: "8px 13px", fontWeight: 700, cursor: "pointer", fontSize: 13, fontFamily: "inherit",
        }}>{fmtFn ? fmtFn(o) : o}</button>
      ))}
    </div>
  );
}

function readViewPref() { try { return localStorage.getItem("fpap-view") || "auto"; } catch(e) { return "auto"; } }
// Mode ordinador: automatic a partir de 900 px d'ample, o forcat des de l'Inici (Auto / Ordinador / Mobil)
function useWide() {
  const [st, setSt] = useState(() => ({w: (typeof window !== "undefined" && window.innerWidth) || 480, m: readViewPref()}));
  useEffect(() => {
    const f = () => setSt({w: (typeof window !== "undefined" && window.innerWidth) || 480, m: readViewPref()});
    window.addEventListener("resize", f); window.addEventListener("fpap-view", f);
    return () => { window.removeEventListener("resize", f); window.removeEventListener("fpap-view", f); };
  }, []);
  return st.m === "pc" ? true : (st.m === "mobile" ? false : st.w >= 900);
}
function Page({children, full}) {
  const wide = useWide();
  const mw = wide ? (full ? 1240 : 760) : 500;
  return (
    <div style={{background:C.bg, minHeight:"100vh", color:C.text, fontFamily:"system-ui,-apple-system,sans-serif", paddingBottom:80}}>
      <div style={{maxWidth:mw, margin:"0 auto", padding: wide ? "0 28px" : "0 16px"}}>{children}</div>
    </div>
  );
}

function BottomNav({screen, go, hasSession}) {
  const items = [
    {id:"home",    icon:"🏠", label:"Inici"},
    {id:"new",     icon:"＋", label:"Nou"},
    ...(hasSession ? [{id:"session", icon:"🃏", label:"Sessio"}] : []),
    {id:"players", icon:"👥", label:"Jugadors"},
    {id:"history", icon:"📊", label:"Historial"},
  ];
  const wideNav = useWide();
  return (
    <nav style={{position:"fixed", bottom:wideNav?10:0, left:0, right:0, maxWidth:wideNav?560:500, margin:"0 auto", background:C.bg1, border:wideNav?`1px solid ${C.border}`:"none", borderTop:`1px solid ${C.border}`, borderRadius:wideNav?14:0, display:"flex", zIndex:50}}>
      {items.map(item => {
        const a = screen === item.id;
        return (
          <button key={item.id} onClick={() => go(item.id)} style={{flex:1, padding:"10px 0 12px", background:"none", border:"none", cursor:"pointer", display:"flex", flexDirection:"column", alignItems:"center", gap:3, fontFamily:"inherit"}}>
            <span style={{fontSize:18, opacity: a ? 1 : .35}}>{item.icon}</span>
            <span style={{fontSize:9, color: a ? C.gold : C.muted, fontWeight: a ? 700 : 400, letterSpacing:.5, textTransform:"uppercase"}}>{item.label}</span>
            {a && <div style={{width:18, height:2, background:C.gold, borderRadius:1}} />}
          </button>
        );
      })}
    </nav>
  );
}

function EnvPicker({envelopes, onPick, killer, victim}) {
  const [picked, setPicked] = useState(null);
  const [open, setOpen] = useState(false);
  const COLS = ["#7c3aed","#a855f7","#6d28d9","#8b5cf6","#5b21b6","#c084fc"];
  const pick = i => { if(picked !== null) return; setPicked(i); setTimeout(() => setOpen(true), 600); };
  if(!open) return (
    <div style={{textAlign:"center"}}>
      <div style={{fontSize:12, color:"#c084fc", marginBottom:4}}>🎭 MYSTERY BOUNTY</div>
      <div style={{fontWeight:800, fontSize:15, marginBottom:16}}>
        <span style={{color:C.green}}>{killer}</span><span style={{color:C.muted2}}> mata </span><span style={{color:C.red}}>{victim}</span>
      </div>
      <div style={{color:C.muted2, fontSize:12, marginBottom:20}}>{picked === null ? "Tria un sobre!" : "Obrint..."}</div>
      <div style={{display:"flex", flexWrap:"wrap", gap:10, justifyContent:"center", maxWidth:300, margin:"0 auto"}}>
        {envelopes.map((_, i) => (
          <div key={i} onClick={() => pick(i)} style={{
            width:52, height:68, borderRadius:10, cursor: picked===null ? "pointer" : "default",
            background: picked===i ? C.gold : COLS[i%COLS.length],
            border: `2px solid ${picked===i ? C.gold : "rgba(255,255,255,.2)"}`,
            display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
            transform: picked===i ? "scale(1.1)" : "scale(1)", transition:"all .3s",
          }}>
            <div style={{fontSize:24}}>{picked===i ? "📨" : "✉️"}</div>
            <div style={{fontSize:9, color:"rgba(255,255,255,.7)", marginTop:2}}>#{i+1}</div>
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <div style={{textAlign:"center"}}>
      <div style={{fontSize:12, color:"#c084fc", marginBottom:8}}>🎭 OBERT!</div>
      <div style={{fontSize:56, fontWeight:900, color:C.gold}}>{envelopes[picked]}€</div>
      <div style={{color:C.muted2, fontSize:13, marginBottom:20}}>Sobre #{(picked||0)+1}</div>
      <Btn gold onClick={() => onPick(picked||0, envelopes[picked||0])}>Confirmar</Btn>
    </div>
  );
}

function WinAnimation({winner, prize, onDone}) {
  const [phase, setPhase] = useState(0); // 0=confetti 1=reveal 2=done
  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 800);
    const t2 = setTimeout(() => setPhase(2), 3500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);
  const confettiColors = ["#ffd700","#22c55e","#3b82f6","#a855f7","#ef4444","#f97316","#ec4899"];
  const pieces = Array.from({length:24}, (_,i) => ({
    id:i,
    color: confettiColors[i % confettiColors.length],
    left: (i*7.3) % 100,
    delay: (i*0.08) % 1.2,
    size: 8 + (i%3)*4,
  }));
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.95)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",zIndex:999,overflow:"hidden"}}>
      {/* Confetti */}
      {pieces.map(p => (
        <div key={p.id} style={{
          position:"absolute", top:-20, left:`${p.left}%`,
          width:p.size, height:p.size, background:p.color, borderRadius:2,
          animation:`confettiFall 2.5s ${p.delay}s ease-in forwards`,
          opacity:phase>=0?1:0,
        }}/>
      ))}
      <style>{`
        @keyframes confettiFall {
          0%   { transform: translateY(0) rotate(0deg); opacity:1; }
          100% { transform: translateY(110vh) rotate(720deg); opacity:0; }
        }
        @keyframes popIn {
          0%   { transform: scale(0.3); opacity:0; }
          60%  { transform: scale(1.15); }
          100% { transform: scale(1); opacity:1; }
        }
        @keyframes shimmer {
          0%,100% { text-shadow: 0 0 20px #ffd700, 0 0 40px #ffd700; }
          50%      { text-shadow: 0 0 40px #ffd700, 0 0 80px #fff; }
        }
      `}</style>
      {/* Winner reveal */}
      <div style={{
        textAlign:"center", padding:"0 24px",
        animation: phase>=1 ? "popIn .6s ease forwards" : "none",
        opacity: phase>=1 ? 1 : 0,
      }}>
        <div style={{fontSize:72, marginBottom:8, animation:"shimmer 1.5s ease infinite"}}>{winner.emoji||"🏆"}</div>
        <div style={{fontSize:13,color:"#ffd70099",letterSpacing:3,textTransform:"uppercase",marginBottom:8}}>Campio del torneig</div>
        <div style={{fontSize:36,fontWeight:900,color:"#ffd700",marginBottom:8,letterSpacing:1}}>{winner.name}</div>
        <div style={{fontSize:48,fontWeight:900,color:"#fff",marginBottom:24}}>{prize}€</div>
        <div style={{fontSize:28,marginBottom:32}}>🥇🎉🏆🎉🥇</div>
        {phase>=2 && (
          <button onClick={onDone} style={{background:"#ffd700",color:"#000",border:"none",borderRadius:14,padding:"16px 40px",fontWeight:900,fontSize:16,cursor:"pointer",fontFamily:"inherit",letterSpacing:1}}>
            Ver resultats
          </button>
        )}
      </div>
    </div>
  );
}

const EMOJIS = ["😀","😎","🦁","🐯","🦊","🐺","🦅","🐉","🃏","💣","⚡","🔥","🎯","💀","🌊","🎲","🤠","👑","🧠","💎"];
const BUYINS = [3,5,10,15,20,25,50];
const CHIPSETS = [500,1000,1500,2000,3000,5000];

export default function App() {
  // -- State ------------------------------------------------------------------
  const [pool, setPool]       = useState([]);
  const [history, setHistory] = useState([]);
  const [session, setSession] = useState(null);
  const [endRec, setEndRec]   = useState(null);
  const [screen, setScreen]   = useState("home");
  const [tab, setTab]         = useState("table");

  // Wizard
  const [wStep, setWStep]   = useState(0);
  const [wFmt, setWFmt]     = useState(FMTS[0]);
  const [wLobby, setWLobby] = useState([]);
  const [wInfo, setWInfo]   = useState({name:"", number:"", date: new Date().toISOString().slice(0,10)});
  const [wCfg, setWCfg]     = useState({buyIn:5, bpct:40, chips:1000, startH:16, durH:5, maxT:9, freeze:true, freezeLvl:4, lvlMins:0});
  const [wHost, setWHost]   = useState("");

  // Players form
  const [pForm, setPForm] = useState({name:"", emoji:"😀"});
  const [pEdit, setPEdit] = useState(null);

  // Modals
  const [elimModal, setElimModal]   = useState(null);
  const [confirModal, setConf]      = useState(null);
  const [envModal, setEnvModal]     = useState(null);

  // Admin
  const [isAdmin, setIsAdmin]   = useState(() => sessionStorage.getItem("fpap-admin") === "1");
  const [showLogin, setShowLogin] = useState(false);
  const [lUser, setLUser]         = useState("");
  const [lPw, setLPw]             = useState("");
  const [lErr, setLErr]           = useState("");

  const [showWin, setShowWin]   = useState(null);
  const [rankSeason, setRankSeason] = useState("all");
  const [wBlinds, setWBlinds] = useState(null);
  const [wBlEdit, setWBlEdit] = useState(false);
  const [blEdit, setBlEdit]   = useState(false);
  const [clockNote, setClockNote] = useState(null);
  const [ev, setEv]             = useState({});
  const [evMeta, setEvMeta]     = useState({tickets:[], satPot:0});
  const [tvSlot, setTvSlot]     = useState(null);
  const [regSel, setRegSel]     = useState("");
  const [regName, setRegName]   = useState("");
  const [evMsg, setEvMsg]       = useState(null);
  const wide = useWide();

  // History
  const [hDetail, setHDetail] = useState(null);
  const [hEdit,   setHEdit]   = useState(null);

  const timerRef = useRef(null);
  const curRef   = useRef({pool, history, session, ev, evMeta});
  useEffect(() => { curRef.current = {pool, history, session, ev, evMeta}; }, [pool, history, session, ev, evMeta]);

  // Load
  useEffect(() => {
    const d = load();
    if(!d) return;
    if(d.pool)    setPool(d.pool);
    if(d.history) setHistory(d.history);
    if(d.session && d.session.fmtId !== "mainevent") {
      let s = d.session;
      if(s.running && s.ts && s.blinds) {
        const el = Math.floor((Date.now() - s.ts) / 1000);
        if(el > 1) s = advanceClock(s, el).s;
      }
      setSession(s);
    }
    try {
      const raw = localStorage.getItem("fpap-ev1");
      if(raw) { const dd = JSON.parse(raw); setEv(dd.ev || {}); setEvMeta(dd.meta || {tickets:[], satPot:0}); }
    } catch(err) {}
  }, []);

  // Main Event II: es guarda cada 4 s (nomes la pestanya admin) i les altres pestanyes es sincronitzen
  const saveEvNow = (e, m) => { try { localStorage.setItem("fpap-ev1", JSON.stringify({ev: e, meta: m})); } catch(err) {} };
  useEffect(() => {
    const flush = () => {
      if(sessionStorage.getItem("fpap-admin") !== "1") return;
      const c = curRef.current;
      const merged = {...(c.ev || {})};
      if(c.session && c.session.evSlot) merged[c.session.evSlot] = c.session;
      saveEvNow(merged, c.evMeta || {tickets:[], satPot:0});
    };
    const id = setInterval(flush, 4000);
    const onHide = () => { if(document.hidden) flush(); };
    document.addEventListener("visibilitychange", onHide);
    const onSt = e => {
      if(e.key === "fpap-ev1" && e.newValue) {
        try { const d = JSON.parse(e.newValue); setEv(d.ev || {}); setEvMeta(d.meta || {tickets:[], satPot:0}); } catch(err) {}
      }
    };
    window.addEventListener("storage", onSt);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onHide); window.removeEventListener("storage", onSt); };
  }, []);

  // Rellotge de cegues: es basa en l'hora real (Date.now) per no perdre temps
  // si es bloqueja el mobil o es canvia de pestanya
  const lastTickRef = useRef(Date.now());
  useEffect(() => {
    if(!session || !session.running) { clearInterval(timerRef.current); return; }
    lastTickRef.current = Date.now();
    const tick = () => {
      const now = Date.now();
      const elapsed = Math.floor((now - lastTickRef.current) / 1000);
      if(elapsed < 1) return;
      lastTickRef.current += elapsed * 1000;
      const prev = curRef.current.session;
      if(!prev || !prev.running || !prev.blinds) return;
      const r = advanceClock(prev, elapsed);
      curRef.current = {...curRef.current, session: r.s};
      setSession(r.s);
      if(elapsed >= 5) {
        setClockNote("Rellotge posat al dia: +" + (elapsed >= 90 ? Math.round(elapsed / 60) + " min" : elapsed + " s") + " mentre l'app era en segon pla");
        setTimeout(() => setClockNote(null), 6000);
      }
      if(r.leveled) {
        if(navigator && navigator.vibrate) navigator.vibrate([200,100,200]);
        playLevelUp();
      }
      if(r.leveled || r.s.timeLeft % 5 === 0) save(curRef.current.pool, curRef.current.history, r.s);
    };
    timerRef.current = setInterval(tick, 1000);
    // Mante la pantalla encesa mentre corre el rellotge (si el navegador ho permet)
    let lock = null;
    const getLock = () => {
      try {
        if(navigator.wakeLock && navigator.wakeLock.request && !lock) {
          navigator.wakeLock.request("screen").then(l => { lock = l; }).catch(() => {});
        }
      } catch(e) {}
    };
    getLock();
    const onVis = () => { if(!document.hidden) { tick(); lock = null; getLock(); } };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timerRef.current);
      document.removeEventListener("visibilitychange", onVis);
      try { if(lock && lock.release) lock.release().catch(() => {}); } catch(e) {}
    };
  }, [session ? session.running : false]);

  // Freezeout automatic: tanca recompres al final del nivell escollit
  useEffect(() => {
    if(!session || !session.freeze || !session.rebuyOpen) return;
    const lim = session.freezeIdx != null ? session.freezeIdx + 1 : session.freezeLvl;
    if(session.curLvl >= lim) upSess(applyCloseRebuys);
  }, [session ? session.curLvl : 0, session ? session.rebuyOpen : false]);

  // -- Helpers ----------------------------------------------------------------
  // Web Audio: so quan canvia nivell
  const playLevelUp = () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const notes = [523, 659, 784, 1047]; // Do Mi Sol Do
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = "sine";
        const t = ctx.currentTime + i * 0.12;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.3, t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        osc.start(t); osc.stop(t + 0.3);
      });
    } catch(e) {}
  };

  const go = s => {
    if(s === "new") { setWStep(0); setWInfo({name:"",number:"",date:new Date().toISOString().slice(0,10)}); setWLobby([]); setWHost(""); setWBlinds(null); setWBlEdit(false); setWFmt(FMTS[0]); }
    setEndRec(null);
    setScreen(s);
  };

  const upSess = fn => {
    setSession(prev => {
      if(!prev) return prev;
      const next = fn(prev);
      save(curRef.current.pool, curRef.current.history, next);
      return next;
    });
  };

  const doLogin = () => {
    if(checkAdmin(lUser, lPw)) {
      sessionStorage.setItem("fpap-admin","1");
      setIsAdmin(true); setShowLogin(false); setLUser(""); setLPw(""); setLErr("");
    } else { setLErr("Credencials incorrectes"); }
  };
  const doLogout = () => { sessionStorage.removeItem("fpap-admin"); setIsAdmin(false); };

  const getRank = (sel) => {
    const acc = {};
    history.filter(s => s.kind !== "sat" && (!sel || sel === "all" || (seasonOf(s.date) || {}).label === sel)).forEach(s => {
      (s.winners||[]).forEach((w,i) => {
        if(!acc[w.name]) acc[w.name] = {name:w.name, sessions:0, earned:0, wins:0};
        acc[w.name].sessions++;
        acc[w.name].earned = f2(acc[w.name].earned + (w.prize||0));
        if(i===0) acc[w.name].wins++;
      });
    });
    return Object.values(acc).sort((a,b) => b.earned - a.earned);
  };

  const lobbyPl = pool.filter(p => wLobby.includes(p.id));
  const STEPS = ["ℹ Info","🎮 Format","👥 Jugadors","⚙ Config"];
  const sOff = 0;

  // -- Close rebuys ------------------------------------------------------------
  const closeRebuys = () => { upSess(applyCloseRebuys); };

  // -- Start session ------------------------------------------------------------
  const startSession = () => {
    if(session && session.evSlot) { const evN0 = {...ev, [session.evSlot]: session}; setEv(evN0); saveEvNow(evN0, evMeta); }
    const fmt = wFmt;
    const {buyIn, bpct, chips, startH, durH, maxT, freeze, freezeLvl, lvlMins} = wCfg;
    const bPH = bountyPerHead(buyIn, bpct, fmt.bounty);
    const bountyR = bPH / buyIn;
    const lpl = lobbyPl;
    const hostPl = lpl.find(p => p.id === wHost);
    const hostName = hostPl ? (hostPl.name) : "";

    const autoBl = genBlinds(chips, lpl.length, maxT, durH*60, startH, fmt, lvlMins);
    const sig = [chips, lpl.length, maxT, durH, startH, fmt.id, lvlMins].join("|");
    const blinds = (wBlinds && wBlinds.sig === sig) ? wBlinds.list : autoBl;
    const bPool = fmt.id === "mystery" ? f2(lpl.length * bPH) : 0;
    const players = lpl.map(pl => ({
      id:pl.id, name:pl.name, emoji:pl.emoji,
      active:true, rebuys:0, bounty:bPH, cashed:0, buyIn,
    }));
    const tables = drawTables(players, maxT);
    const sess = {
      id:Date.now(), name: wInfo.name || (wInfo.number ? `Torneig #${wInfo.number}` : "Torneig"),
      number: wInfo.number, date: wInfo.date,
      fmtId:fmt.id, fmtLabel:fmt.label, fmtEmoji:fmt.emoji, fmtColor:fmt.color,
      buyIn, bountyR, bPH, maxT, freeze, freezeLvl, bountyPoolTotal:bPool, startH,
      mystPool:[], prizes:null, prizesOut:false,
      players, tables, blinds, curLvl:0, timeLeft: blinds[0].mins*60,
      running:false, rebuyOpen:fmt.rebuy, killFeed:[],
      hostName, damages:"", foodTotal:"", foodPayer:"", ts:Date.now(),
    };
    setSession(sess); save(pool, history, sess);
    setEndRec(null); setScreen("session"); setTab("table");
  };

  // -- Elimination ------------------------------------------------------------
  const doElim = (vi, ki, mystAmt) => {
    upSess(s => {
      const pl = [...s.players];
      const victim = {...pl[vi]};
      const killer = ki != null ? {...pl[ki]} : null;
      const vb = victim.bounty || 0;
      const fmt = getFmt(s.fmtId);
      const entry = {victim:`${victim.emoji} ${victim.name}`, noKiller:!killer};
      if(killer) {
        entry.killer = `${killer.emoji} ${killer.name}`;
        if(fmt.id==="bounty" && !s.rebuyOpen)   { killer.cashed = f2((killer.cashed||0)+vb); entry.bounty=vb; }
        else if(fmt.id==="mystery" && !s.rebuyOpen && mystAmt!=null) { killer.cashed = f2((killer.cashed||0)+mystAmt); entry.bounty=mystAmt; }
        pl[ki] = killer;
      }
      if(s.rebuyOpen) {
        victim.active = false; victim.pendingR = true; victim.killedBy = killer ? killer.name : null;
        pl[vi] = victim;
        return {...s, players:pl, killFeed:[entry, ...s.killFeed]};
      }
      const still = pl.filter(p => p.active && !p.pendingR).length;
      victim.active = false; victim.pendingR = false; victim.bounty = 0; victim.finishPos = still;
      pl[vi] = victim;
      const rb = smartRebalance(s, s.tables||[], victim.id);
      const nt = rb.tables;
      const vTab = (s.tables||[]).find(t => t.seats.some(x => x.id === victim.id));
      const tm = {id: Date.now(), msg: victim.emoji + " " + victim.name + " eliminat" + (vTab ? " (Taula " + vTab.id + ")" : "") + (rb.pending ? PEND_TXT : ""), moves: rb.moves, broken: rb.broken, ts: Date.now(), dismissed: false};
      const np = paidByEntries(pl.reduce((a,p) => a + 1 + (p.rebuys||0), 0));
      const nf = still<=np && !s.finalists && !(s.finalists||[]).find(f=>f.name===victim.name)
        ? [...(s.finalists||[]), {name:victim.name, pos:still}]
        : (s.finalists||[]);
      return {...s, players:pl, tables:nt, killFeed:[entry,...s.killFeed], finalists:nf, tableMoves:tm, moveLog:[tm, ...(s.moveLog||[])].slice(0, 12)};
    });
    setElimModal(null); setEnvModal(null); setConf(null);
  };

  const doRebuy = vi => {
    upSess(s => {
      const pl = [...s.players]; const p = {...pl[vi]};
      p.active = true; p.pendingR = false; p.killedBy = null; p.rebuys = (p.rebuys||0)+1;
      const fmt = getFmt(s.fmtId);
      const nb = s.fmtId==="mystery" ? f2((s.bountyPoolTotal||0)+s.bPH) : s.bountyPoolTotal;
      pl[vi] = p;
      let nt = s.tables||[];
      if(!nt.some(t=>t.seats.some(se=>se.id===p.id)) && nt.length>0) {
        const mn = nt.reduce((a,b) => a.seats.length<=b.seats.length?a:b);
        nt = nt.map(t => t.id===mn.id ? {...t,seats:[...t.seats,{id:p.id,name:p.name,emoji:p.emoji}]} : t);
      }
      return {...s, players:pl, tables:nt, bountyPoolTotal:nb};
    });
  };

  const onEnvPick = (idx, amt) => {
    upSess(s => { const mp=[...(s.mystPool||[])]; mp.splice(idx,1); return {...s,mystPool:mp}; });
    if(envModal.selfDraw) {
      upSess(s => {
        const pl=[...s.players]; const wi=s.players.findIndex(p=>p.active);
        if(wi===-1) return s;
        const w={...pl[wi]}; w.cashed=f2((w.cashed||0)+amt); pl[wi]=w;
        return {...s,players:pl,killFeed:[{victim:`${w.emoji} ${w.name}`,bounty:amt,selfDraw:true},...s.killFeed]};
      });
      setEnvModal(null);
    } else { doElim(envModal.vi, envModal.ki, amt); }
  };

  const togglePaid = (id, name) => {
    const upd = r => (r && r.id === id) ? {...r, paid: {...(r.paid || {}), [name]: !((r.paid || {})[name])}} : r;
    const h = history.map(upd);
    setHistory(h); setEndRec(prev => upd(prev)); save(pool, h, session || undefined);
  };

  // Tanca un torneig: crea el registre, els pagaments del pot i marca el torneig del Main Event II com a acabat
  const completeTournament = (s0, fp, money, finalists, fmt, extraRec) => {
    const pb = buildPayouts(fp, finalists, money, fmt.bounty, s0.leftoverTo, s0.buyIn);
    const extraMap = {};
    pb.payouts.forEach(p => { if(p.extra > 0) extraMap[p.name] = p.extra; });
    const st = settle(fp, finalists, money.prizes, fmt, {
      damages: money.dmg, foodTotal: Math.round(num(s0.foodTotal)), foodPayer: s0.foodPayer, host: s0.hostName, foodContrib: s0.foodContrib,
      extra: extraMap, keep: pb.keep, fee: money.fee, trophy: money.trophy,
    });
    const sn = seasonOf(s0.date);
    const slot = s0.evSlot ? evSlotOf(s0.evSlot) : null;
    const rec = {
      id:s0.id, name:s0.name, number:s0.number, date:s0.date,
      fmtId:s0.fmtId, fmtLabel:s0.fmtLabel, fmtEmoji:s0.fmtEmoji, fmtColor:s0.fmtColor||C.gold,
      buyIn:s0.buyIn, pot:money.pot, numPlayers:fp.length,
      entries:money.entries, np:money.np, damages:money.dmg, potNet:money.net, fee:money.fee, trophy:money.trophy || 0,
      host:s0.hostName || "", foodTotal:Math.round(num(s0.foodTotal)), foodPayer:s0.foodPayer || "", foodContrib:s0.foodContrib || null,
      payouts:pb.payouts, potCash:pb.potCash, keep:pb.keep, leftoverTo:s0.leftoverTo || "winner", paid:{},
      season: sn ? sn.label : "", killFeed:s0.killFeed || [],
      winners: finalists.map((f,i) => ({name:f.name, emoji:f.emoji||"🃏", prize:money.prizes[i]||0})),
      transfers:st.transfers, summary:st.summary,
      evId: s0.evId || null, evSlot: s0.evSlot || null, evName: slot ? EV_NAME + " - " + slot.short : null, kind: s0.kind || "std",
      ...(extraRec || {}),
    };
    const h = [rec, ...history];
    let evN = ev; let metaN = evMeta;
    if(s0.evSlot) evN = {...ev, [s0.evSlot]: {done:true, rec:rec}};
    if(s0.kind === "sat") {
      metaN = {tickets: rec.ticketList || [], satPot: money.cashIn};
      if(evN.main && !evN.main.done) evN = {...evN, main: applyTickets(evN.main, metaN)};
    }
    setHistory(h); setSession(null); setEndRec(rec); setEv(evN); setEvMeta(metaN);
    save(pool, h, null); saveEvNow(evN, metaN); setScreen("session");
    if(s0.kind !== "sat" && rec.winners && rec.winners[0]) {
      setShowWin({name:rec.winners[0].name, emoji:rec.winners[0].emoji||"🏆", prize:rec.winners[0].prize});
    }
  };

  const endHU = () => {
    const br = session.bracket;
    if(!huFinished(br)) return;
    clearInterval(timerRef.current);
    const fin = br.rounds[br.rounds.length - 1][0];
    const first = fin.w, second = huLoser(fin), third = br.third ? br.third.w : null;
    const pos = {}; pos[first] = 1; if(second) pos[second] = 2; if(third) pos[third] = 3;
    const s1 = {...session, fixedNp:3, splits:[0.5, 0.3, 0.2]};
    const fp = session.players.map(p => ({...p, spent: playerSpent(p, session), finishPos: pos[p.id] || 4}));
    const money = sessionMoney(s1);
    const finalists = [first, second, third].filter(Boolean).map((id, i) => { const p = fp.find(x => x.id === id); return {name:p.name, emoji:p.emoji, pos:i+1}; });
    completeTournament(s1, fp, money, finalists, getFmt("normal"), null);
  };

  const endTournament = () => {
    if(!session) return;
    clearInterval(timerRef.current);
    if(session.kind === "hu") { endHU(); return; }
    const fmt = getFmt(session.fmtId);
    const s0 = applyCloseRebuys(session);
    const isSat = s0.kind === "sat";
    let fp = [...s0.players];
    const winner = isSat ? null : fp.find(p => p.active);
    if(winner) { const wi = fp.findIndex(p => p.id === winner.id); fp[wi] = {...fp[wi], finishPos:1}; }
    fp = fp.map(p => ({...p, spent: playerSpent(p, s0)}));
    const money = sessionMoney(s0);
    if(isSat) {
      const holders = fp.filter(p => p.active).slice(0, Math.floor(money.cashIn / 10));
      completeTournament({...s0, damages:"", foodTotal:"", foodPayer:"", leftoverTo:"pot"}, fp, {...money, np:0, prizes:[], dmg:0, fee:0, net:0}, holders.map(p => ({name:p.name, emoji:p.emoji, pos:1})), fmt, {
        winners: holders.map(p => ({name:p.name, emoji:p.emoji, prize:0, ticket:true})),
        ticketList: holders.map(p => ({id:p.id, name:p.name, emoji:p.emoji})), satPot: money.cashIn, payouts: [], keep: 0, potCash: money.cashIn, transfers: [],
      });
      return;
    }
    const finalists = fp.filter(p => p.finishPos && p.finishPos <= money.np)
      .sort((a,b) => a.finishPos - b.finishPos).map(p => ({name:p.name, emoji:p.emoji, pos:p.finishPos}));
    completeTournament(s0, fp, money, finalists, fmt, null);
  };

  // -- Main Event II: obrir torneig, inscripcions i Heads-Up ----------------------------------------------------
  const parkSession = () => {
    if(!session || !session.evSlot) return ev;
    const evN = {...ev, [session.evSlot]: session};
    setEv(evN); saveEvNow(evN, evMeta);
    return evN;
  };
  const openSlot = (slotId) => {
    const slot = evSlotOf(slotId); if(!slot) return;
    if(session && !session.evSlot) { setEvMsg("Tens un torneig normal en curs. Finalitza'l abans d'obrir un torneig del Main Event II."); return; }
    setEvMsg(null);
    if(session && session.evSlot === slotId) { setEndRec(null); setTab("table"); setScreen("session"); return; }
    const evN = parkSession();
    let target = evN[slotId];
    if(target && target.done) { setHDetail(target.rec.id); setScreen("history"); return; }
    if(!target) target = createEvSession(slot);
    if(slotId === "main") { target = applyTickets(target, evMeta); if(target.trophy == null) target = {...target, trophy: 20}; }
    if(target.running && target.ts) { const el = Math.floor((Date.now() - target.ts) / 1000); if(el > 1) target = advanceClock(target, el).s; }
    const evN2 = {...evN, [slotId]: target};
    setEv(evN2); saveEvNow(evN2, evMeta);
    setSession(target); setEndRec(null); setTab("table"); setScreen("session");
    save(pool, history, target);
  };
  const registerPlayer = (pp) => {
    upSess(s => {
      if(!s.rebuyOpen) return s;
      if(s.players.find(p => p.id === pp.id || p.name === (pp.name))) return s;
      const np = newEvPlayer(pp, s);
      return {...s, players: [...s.players, np], tables: seatPlayer(s.tables || [], np, s.maxT || 9)};
    });
  };
  const quickRegister = () => {
    const nm = regName.trim(); if(!nm) return;
    const pp = {id: Date.now(), name: nm, emoji: EMOJIS[pool.length % EMOJIS.length] || "🃏"};
    const np2 = [...pool, pp];
    setPool(np2); curRef.current = {...curRef.current, pool: np2};
    registerPlayer(pp); setRegName("");
  };
  const huDraw = () => {
    upSess(s => {
      if(s.bracket || s.players.length < 4) return s;
      return {...s, rebuyOpen:false, bracket: huBuild(s.players), curLvl:0, timeLeft: s.blinds[0].mins * 60, running:false};
    });
  };
  const huWin = (ri, mi, wid) => { upSess(s => ({...s, bracket: huSetWinner(s.bracket, ri, mi, wid)})); };
  const huRestartClock = (run) => { upSess(s => ({...s, curLvl:0, timeLeft: s.blinds[0].mins * 60, running: run, ts: Date.now()})); };

  // -- Pool -------------------------------------------------------------------
  const savePl = () => {
    if(!pForm.name.trim()) return;
    const p = pEdit!=null ? pool.map(x=>x.id===pEdit?{...x,...pForm}:x) : [...pool,{...pForm,id:Date.now()}];
    setPool(p); save(p,null,undefined); setPForm({name:"",nick:"",emoji:"😀"}); setPEdit(null);
  };
  const delPl = id => { const p=pool.filter(x=>x.id!==id); setPool(p); save(p,null,undefined); };

  const fc = session ? (session.fmtColor || C.gold) : C.gold;

  // -- SC (session computed) --------------------------------------------------
  const SC = session ? (() => {
    const fmt = getFmt(session.fmtId);
    const entries = session.players.reduce((a,p)=>a+(1+(p.rebuys||0)),0);
    const money = sessionMoney(session);
    const pot = money.pot;
    const np = money.np;
    const prizes = money.prizes;
    const active = session.players.filter(p=>p.active&&!p.pendingR);
    const pendingR = session.players.filter(p=>p.pendingR);
    const bl = session.blinds[session.curLvl] || session.blinds[session.blinds.length-1];
    const nextBl = session.blinds[session.curLvl+1];
    const pct = (session.timeLeft / ((bl.mins||20)*60)) * 100;
    const totalBC = f2(session.players.reduce((a,p)=>a+(p.cashed||0),0));
    const mystPool = session.mystPool || [];
    return {fmt,pot,np,prizes,money,entries,active,pendingR,bl,nextBl,pct,totalBC,mystPool};
  })() : null;

  // --------------------------------------------------------------------------
  // HOME
  // --------------------------------------------------------------------------
  if(showWin) {
    return <WinAnimation winner={showWin} prize={showWin.prize} onDone={()=>setShowWin(null)} />;
  }

  if(screen === "tv") {
    const tvS = tvSlot === "_open" ? session : ((session && session.evSlot === tvSlot) ? session : ((ev[tvSlot] && !ev[tvSlot].done) ? ev[tvSlot] : null));
    return <TvDisplay s={tvS} evName={tvS && tvS.evSlot ? EV_NAME + " - " + EV_SUB : "FPAP"} onClose={()=>setScreen(tvSlot === "_open" ? "session" : "event")} />;
  }

  if(screen === "event") {
    const liveOf = id => (session && session.evSlot === id) ? session : ((ev[id] && !ev[id].done) ? ev[id] : null);
    const recOf = id => (ev[id] && ev[id].done) ? ev[id].rec : null;
    const statusTxt = lv => {
      const b = lv.blinds[Math.min(lv.curLvl, lv.blinds.length - 1)];
      const part = lv.kind === "hu" ? (lv.bracket ? "quadre fet" : "inscripcio") : (b.brk ? "descans" : "nivell " + b.level);
      return lv.players.length + " jugadors - " + part + " - " + (lv.rebuyOpen ? "registre obert" : "registre tancat") + " - " + (lv.running ? "en marxa" : "aturat");
    };
    const day = {};
    EV_SLOTS.forEach(sl => { const r = recOf(sl.id); if(r) (r.summary || []).forEach(p => { const d = day[p.name] || (day[p.name] = {name:p.name, emoji:p.emoji, spent:0, earned:0}); d.spent += (p.spent || 0); d.earned += (p.earned || 0); }); });
    const dayRows = Object.keys(day).map(k => ({...day[k], net: day[k].earned - day[k].spent})).sort((a, b) => b.net - a.net);
    return (
      <Page full>
        <div style={{padding:"22px 0 12px",display:"flex",alignItems:"center",gap:12}}>
          <button onClick={()=>go("home")} style={{background:"none",border:"none",color:C.muted2,fontSize:22,cursor:"pointer",fontFamily:"inherit"}}>←</button>
          <div style={{flex:1}}><div style={{fontSize:9,color:"#fbbf24",letterSpacing:3,fontWeight:700}}>FPAP - NADAL</div><div style={{fontSize:20,fontWeight:900}}>🎄 {EV_NAME}</div><div style={{fontSize:12,color:"#fbbf24",fontWeight:700}}>{EV_SUB}</div></div>
        </div>
        {evMsg&&<div style={{background:C.red+"22",border:"1px solid "+C.red,borderRadius:10,padding:"10px 12px",marginBottom:10,fontSize:12,color:C.red}}>{evMsg}</div>}
        {evMeta.tickets.length>0&&(
          <div style={{background:C.green+"18",border:"1px solid "+C.green,borderRadius:12,padding:"10px 14px",marginBottom:10,fontSize:12,color:C.green}}>
            🎟 {evMeta.tickets.length} tiquets pel Main Event ({evMeta.tickets.map(t=>t.name).join(", ")}) - el pot del satel.lit ({evMeta.satPot}€) s'afegeix al pot del Main Event.
          </div>
        )}
        <div style={wide?{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16,alignItems:"start"}:{}}>
        {EV_SLOTS.map(sl=>{
          const lv = liveOf(sl.id); const rc = recOf(sl.id);
          return (
            <div key={sl.id} style={{background:C.bg1,border:"1px solid "+sl.color+"66",borderLeft:"5px solid "+sl.color,borderRadius:14,padding:"14px 16px",marginBottom:12}}>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                <span style={{fontSize:28}}>{sl.emoji}</span>
                <div style={{flex:1}}><div style={{fontWeight:800,fontSize:15}}>{sl.name}</div><div style={{fontSize:11,color:C.muted2}}>{sl.time}</div></div>
                {rc&&<Badge label="Finalitzat" color={C.muted2}/>}
                {lv&&<Badge label="En curs" color={sl.color}/>}
              </div>
              <div style={{fontSize:11,color:C.muted2,margin:"8px 0"}}>{sl.desc}</div>
              {lv&&<div style={{fontSize:12,color:sl.color,fontWeight:700,marginBottom:8}}>{statusTxt(lv)}</div>}
              {rc&&<div style={{fontSize:12,color:C.gold,fontWeight:700,marginBottom:8}}>{rc.kind==="sat" ? "Tiquets: "+((rc.tickets||[]).join(", ")||"cap") : "Guanyador: "+(rc.winners&&rc.winners[0]?rc.winners[0].name+" ("+rc.winners[0].prize+"€)":"-")}</div>}
              <div style={{display:"flex",gap:8}}>
                {(isAdmin||lv||rc)&&<Btn small gold={!rc} outline={!!rc} onClick={()=>openSlot(sl.id)}>{rc?"Veure resultat":(lv?"Obrir":(isAdmin?"Crear i obrir":"Veure"))}</Btn>}
                {lv&&<Btn small outline onClick={()=>{setTvSlot(sl.id);setScreen("tv");}}>📺 Pantalla</Btn>}
              </div>
            </div>
          );
        })}
        </div>
        {dayRows.length>0&&(
          <Card>
            <Label>Resum del dia (torneigs acabats)</Label>
            {dayRows.map(r=>(
              <div key={r.name} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 0",borderBottom:"1px solid "+C.border}}>
                <span style={{fontSize:18}}>{r.emoji||"🃏"}</span><span style={{flex:1,fontSize:13,fontWeight:600}}>{r.name}</span>
                <span style={{fontSize:11,color:C.muted2}}>{r.spent}€ - {r.earned}€</span>
                <strong style={{minWidth:52,textAlign:"right",color:r.net>=0?C.green:C.red}}>{r.net>=0?"+":""}{r.net}€</strong>
              </div>
            ))}
          </Card>
        )}
        <BottomNav screen={screen} go={go} hasSession={!!session} />
      </Page>
    );
  }

  if(screen === "home") {
    const rank = getRank(); const last = history[0];
    return (
      <Page full>
        {showLogin && (
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.92)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:999,padding:20}}>
            <div style={{...S.card,border:`1px solid ${C.gold}`,maxWidth:340,width:"100%",borderRadius:18,padding:28}}>
              <div style={{fontWeight:800,fontSize:18,color:C.gold,marginBottom:16}}>🔐 Acces admin</div>
              <div style={{display:"flex",flexDirection:"column",gap:10,marginBottom:16}}>
                <input value={lUser} onChange={e=>setLUser(e.target.value)} type="text" placeholder="Usuari" style={{...S.input}} />
                <input value={lPw} onChange={e=>setLPw(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doLogin()} type="password" placeholder="Contrasenya" style={{...S.input,border:`1px solid ${lErr?C.red:C.border}`}} />
                {lErr && <div style={{color:C.red,fontSize:12}}>{lErr}</div>}
              </div>
              <div style={{display:"flex",gap:8}}>
                <Btn full onClick={()=>{setShowLogin(false);setLErr("");}}>Cancel - lar</Btn>
                <Btn full gold onClick={doLogin}>Entrar</Btn>
              </div>
            </div>
          </div>
        )}
        <div style={{padding:"28px 0 16px",display:"flex",alignItems:"flex-end",justifyContent:"space-between"}}>
          <div>
            <div style={{fontSize:9,color:C.muted,letterSpacing:3,textTransform:"uppercase",marginBottom:4}}>Federacio Privada</div>
            <div style={{fontSize:30,fontWeight:900,color:C.gold,letterSpacing:2}}>FPAP</div>
          </div>
          <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:6}}>
            <div style={{fontSize:36}}>🃏</div>
            {isAdmin
              ? <button onClick={doLogout} style={{fontSize:10,color:C.green,background:"none",border:`1px solid ${C.green}44`,borderRadius:6,padding:"3px 9px",cursor:"pointer",fontFamily:"inherit"}}>Admin ✓ Sortir</button>
              : <button onClick={()=>setShowLogin(true)} style={{fontSize:10,color:C.muted,background:"none",border:`1px solid ${C.border}`,borderRadius:6,padding:"3px 9px",cursor:"pointer",fontFamily:"inherit"}}>🔐 Admin</button>
            }
          </div>
        </div>
        <div onClick={()=>{setEvMsg(null);setScreen("event");}} style={{background:"linear-gradient(135deg,#7f1d1d 0%,#14532d 100%)",border:"1px solid #fbbf24",borderRadius:18,padding:"16px 18px",marginBottom:14,cursor:"pointer",position:"relative",overflow:"hidden"}}>
          <div style={{position:"absolute",right:12,top:8,fontSize:36}}>🎄</div>
          <div style={{position:"absolute",right:54,bottom:6,fontSize:20,opacity:.8}}>❄️</div>
          <div style={{fontSize:9,color:"#fde68a",letterSpacing:3,fontWeight:700}}>FPAP - NADAL 2026</div>
          <div style={{fontSize:22,fontWeight:900,color:"#fff",lineHeight:1.15}}>{EV_NAME}</div>
          <div style={{fontSize:13,color:"#fbbf24",fontWeight:800,marginBottom:8}}>{EV_SUB}</div>
          <div style={{fontSize:11,color:"#fecaca",lineHeight:1.6}}>🎟 Satel.lit  -  ⚡ All-In or Fold  -  🥊 Heads-Up  -  🏆 Main Event</div>
          <div style={{fontSize:11,color:"#fde68a",marginTop:6,fontWeight:700}}>4 torneigs independents - inscripcio oberta mentre no es tanqui el registre →</div>
        </div>
        {session && !endRec && (
          <div onClick={()=>setScreen("session")} style={{background:C.bg2,border:`1px solid ${C.goldD}`,borderRadius:14,padding:14,marginBottom:10,cursor:"pointer",display:"flex",alignItems:"center",gap:12}}>
            <div style={{width:8,height:8,background:C.green,borderRadius:"50%",boxShadow:`0 0 8px ${C.green}`}} />
            <div style={{flex:1}}>
              <div style={{fontWeight:700,fontSize:14,color:C.gold}}>{session.name}</div>
              <div style={{fontSize:11,color:C.muted2}}>Sessio activa  -  {session.players.filter(p=>p.active).length} en joc</div>
            </div>
            <span style={{color:C.gold}}>▶</span>
          </div>
        )}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8,marginBottom:10}}>
          {[{l:"Torneigs",v:history.length},{l:"Jugadors",v:pool.length},{l:"Top",v:rank[0]?rank[0].earned+"€":"—"}].map(s => (
            <div key={s.l} style={{background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:"12px 8px",textAlign:"center"}}>
              <div style={{fontSize:22,fontWeight:900,color:C.gold}}>{s.v}</div>
              <div style={{fontSize:9,color:C.muted,marginTop:2}}>{s.l}</div>
            </div>
          ))}
        </div>
        {rank.length > 0 && (
          <Card>
            <Label>🏆 Ranking FPAP</Label>
            {rank.slice(0,3).map((r,i) => (
              <div key={r.name} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 0",borderBottom:i<2?`1px solid ${C.border}`:"none"}}>
                <span style={{fontSize:18,width:26}}>{"🥇🥈🥉"[i]}</span>
                <span style={{flex:1,fontWeight:600,fontSize:14}}>{r.name}</span>
                <div style={{textAlign:"right"}}>
                  <div style={{color:C.gold,fontWeight:700}}>{r.earned}€</div>
                  <div style={{fontSize:10,color:C.muted2}}>{r.wins} vic  -  {r.sessions} torneigs</div>
                </div>
              </div>
            ))}
            {rank.length>3 && <div onClick={()=>go("history")} style={{textAlign:"center",paddingTop:10,color:C.gold,fontSize:12,cursor:"pointer"}}>Ranking complet →</div>}
          </Card>
        )}
        {last && (
          <Card>
            <Label>Ultim torneig</Label>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
              <div><div style={{fontWeight:700}}>{last.name}</div><div style={{fontSize:11,color:C.muted2}}>{last.date}  -  {last.fmtEmoji} {last.fmtLabel}</div></div>
              <Badge label={last.pot+"€"} />
            </div>
            {(last.winners||[]).slice(0,2).map((w,i) => (
              <div key={i} style={{fontSize:13,color:C.muted2,marginBottom:2}}>{"🥇🥈"[i]} <span style={{color:C.text}}>{w.name}</span>  -  <span style={{color:C.gold}}>{w.prize}€</span></div>
            ))}
          </Card>
        )}
        {isAdmin
          ? <Btn onClick={()=>go("new")} gold full>+ Nou Torneig</Btn>
          : <div style={{background:"#1a1a0a",border:`1px solid ${C.goldD}`,borderRadius:12,padding:"10px 14px",display:"flex",alignItems:"center",gap:10}}>
              <span>👁</span><span style={{fontSize:12,color:C.muted2}}>Mode <strong style={{color:C.gold}}>espectador</strong>. Toca 🔐 Admin per gestionar.</span>
            </div>
        }
        <div onClick={()=>go("rules")} style={{background:C.bg1,border:`1px solid ${C.border}`,borderRadius:14,padding:"12px 16px",marginTop:12,cursor:"pointer",display:"flex",alignItems:"center",gap:12}}>
          <span style={{fontSize:22}}>📜</span>
          <div style={{flex:1}}><div style={{fontWeight:700,fontSize:14}}>Estatuts i reglament</div><div style={{fontSize:11,color:C.muted2}}>{seasonOf(new Date().toISOString().slice(0,10)).label}</div></div>
          <span style={{color:C.muted}}>→</span>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:6,marginTop:12,justifyContent:"center"}}>
          <span style={{fontSize:11,color:C.muted}}>Vista:</span>
          {[["auto","Auto"],["pc","Ordinador"],["mobile","Mobil"]].map(([v,l])=>(
            <button key={v} onClick={()=>{try{localStorage.setItem("fpap-view",v);}catch(e){} window.dispatchEvent(new Event("fpap-view"));}} style={{padding:"5px 10px",borderRadius:8,cursor:"pointer",fontFamily:"inherit",fontSize:11,fontWeight:700,background:readViewPref()===v?C.gold:C.bg2,color:readViewPref()===v?C.bg:C.muted2,border:"1px solid "+(readViewPref()===v?C.gold:C.border)}}>{l}</button>
          ))}
        </div>
        <BottomNav screen={screen} go={go} hasSession={!!session} />
      </Page>
    );
  }

  // --------------------------------------------------------------------------
  // WIZARD
  // --------------------------------------------------------------------------
  if(screen === "new") {
    const fmt = wFmt;
    const bPHw = bountyPerHead(wCfg.buyIn, wCfg.bpct, fmt.bounty);
    const bountyR = bPHw / wCfg.buyIn;
    const basePot = Math.round(lobbyPl.length * wCfg.buyIn * (1-bountyR));
    const money0 = calcMoney(lobbyPl.length, wCfg.buyIn, bountyR, 0);
    const np = money0.np;
    const basePrizes = money0.prizes;
    const autoBl = lobbyPl.length>=2 ? genBlinds(wCfg.chips,lobbyPl.length,wCfg.maxT,wCfg.durH*60,wCfg.startH,fmt,wCfg.lvlMins) : [];
    const blSig = [wCfg.chips,lobbyPl.length,wCfg.maxT,wCfg.durH,wCfg.startH,fmt.id,wCfg.lvlMins].join("|");
    const blManual = !!(wBlinds && wBlinds.sig === blSig);
    const previewBl = blManual ? wBlinds.list : autoBl;

    return (
      <Page>
        <div style={{padding:"22px 0 14px",display:"flex",alignItems:"center",gap:12}}>
          <button onClick={()=>wStep>0?setWStep(s=>s-1):go("home")} style={{background:"none",border:"none",color:C.muted2,fontSize:22,cursor:"pointer",fontFamily:"inherit"}}>←</button>
          <div style={{fontSize:19,fontWeight:800}}>Nou Torneig</div>
        </div>
        <div style={{display:"flex",gap:5,marginBottom:22}}>
          {STEPS.map((s,i) => (
            <div key={i} onClick={()=>i<(wStep-sOff)&&setWStep(i+sOff)} style={{flex:1,cursor:i<(wStep-sOff)?"pointer":"default"}}>
              <div style={{height:3,borderRadius:2,background:i<=(wStep-sOff)?C.gold:C.border}} />
              <div style={{fontSize:9,color:i===(wStep-sOff)?C.gold:C.muted,marginTop:4,textAlign:"center",fontWeight:i===(wStep-sOff)?700:400}}>{s}</div>
            </div>
          ))}
        </div>

        {/* Step 0 — Info (non-ME only) */}
        {wStep===0 && (
          <div>
            <Card>
              <Label>Informacio</Label>
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                <div><div style={{fontSize:12,color:C.muted2,marginBottom:5}}>Numero</div><Field value={wInfo.number} onChange={v=>setWInfo(i=>({...i,number:v}))} placeholder="ex: 42" type="number" /></div>
                <div><div style={{fontSize:12,color:C.muted2,marginBottom:5}}>Nom</div><Field value={wInfo.name} onChange={v=>setWInfo(i=>({...i,name:v}))} placeholder="ex: Nit de Reis" /></div>
                <div><div style={{fontSize:12,color:C.muted2,marginBottom:5}}>Data</div><Field value={wInfo.date} onChange={v=>setWInfo(i=>({...i,date:v}))} type="date" /></div>
              </div>
            </Card>
            <Btn onClick={()=>setWStep(1)} gold full disabled={!wInfo.date}>Continuar →</Btn>
          </div>
        )}

        {/* Step 1 (non-ME) or Step 0 (ME) — Format */}
        {wStep===1 && (
          <div>
            <Card>
              <Label>Format del torneig</Label>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
                {FMTS.map(m => {
                  const sel = fmt.id===m.id;
                  return (
                    <button key={m.id} onClick={()=>{setWFmt(m);setWCfg(c=>({...c,bpct:m.bpct}));}} style={{padding:"14px 6px",borderRadius:12,cursor:"pointer",textAlign:"center",fontFamily:"inherit",background:sel?m.color+"22":C.bg2,border:`2px solid ${sel?m.color:C.border}`}}>
                      <div style={{fontSize:24,marginBottom:4}}>{m.emoji}</div>
                      <div style={{fontWeight:700,color:sel?m.color:C.text,fontSize:12}}>{m.label}</div>
                      <div style={{fontSize:10,color:C.muted,marginTop:2}}>{{normal:"Classic rebuy",bounty:"Killer cobra",mystery:"Sobres secrets"}[m.id]}</div>
                    </button>
                  );
                })}
              </div>
            </Card>
            <Btn onClick={()=>setWStep(2)} gold full>Continuar →</Btn>
          </div>
        )}

        {/* Step 2 (non-ME) or Step 1 (ME) — Players */}
        {wStep===2 && (
          <div>
            <Card>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
                <Label>Qui juga avui?</Label>
                <span style={{fontSize:12,color:C.gold,fontWeight:700}}>{lobbyPl.length} seleccionats</span>
              </div>
              {pool.length===0 && <div style={{textAlign:"center",padding:24,color:C.muted2}}>Primer afegeix jugadors<br/><Btn small onClick={()=>go("players")} gold>+ Afegir</Btn></div>}
              {pool.map(pl => {
                const chk = wLobby.includes(pl.id);
                return (
                  <button key={pl.id} onClick={()=>setWLobby(l=>l.includes(pl.id)?l.filter(x=>x!==pl.id):[...l,pl.id])} style={{display:"flex",alignItems:"center",gap:12,padding:"11px 13px",background:chk?C.gold+"18":C.bg2,border:`1px solid ${chk?C.gold:C.border}`,borderRadius:12,cursor:"pointer",textAlign:"left",width:"100%",marginBottom:7,fontFamily:"inherit"}}>
                    <div style={{width:21,height:21,borderRadius:5,background:chk?C.gold:"transparent",border:`2px solid ${chk?C.gold:C.muted}`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{chk&&<span style={{color:C.bg,fontSize:12,fontWeight:900}}>✓</span>}</div>
                    <span style={{fontSize:22}}>{pl.emoji}</span>
                    <div style={{flex:1}}>
                      <div style={{fontWeight:700,color:chk?C.text:C.muted2,fontSize:14}}>{pl.name}</div>
                      
                    </div>
                  </button>
                );
              })}
            </Card>
            {lobbyPl.length>=2 && (
              <Card>
                <Label>Amfitrio (opcional)</Label>
                <div style={{fontSize:11,color:C.muted2,marginBottom:8}}>Art. 1: l'amfitrio no participa en el repartiment de les despeses de menjar i beguda.</div>
                <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                  <button onClick={()=>setWHost("")} style={{padding:"7px 12px",borderRadius:9,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700,background:wHost===""?C.gold:C.bg2,color:wHost===""?C.bg:C.muted2,border:`1px solid ${wHost===""?C.gold:C.border}`}}>Cap</button>
                  {lobbyPl.map(pl => (
                    <button key={pl.id} onClick={()=>setWHost(pl.id)} style={{padding:"7px 12px",borderRadius:9,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700,background:wHost===pl.id?C.gold:C.bg2,color:wHost===pl.id?C.bg:C.muted2,border:`1px solid ${wHost===pl.id?C.gold:C.border}`}}>{pl.emoji} {pl.name}</button>
                  ))}
                </div>
              </Card>
            )}
            <Btn onClick={()=>setWStep(3)} gold full disabled={lobbyPl.length<2}>{lobbyPl.length<2?"Selecciona almenys 2":"Continuar →"}</Btn>
          </div>
        )}

        {/* Step 3 (non-ME) or Step 3 (ME) — Config / Summary */}
        {wStep===3 && (
          <div>
              <>
                <Card>
                  <Label>Buy-in</Label>
                  <Chips opts={BUYINS} value={wCfg.buyIn} onChange={v=>setWCfg(c=>({...c,buyIn:v}))} fmt={v=>v+"€"} />
                  {fmt.bounty && (
                    <>
                      <Divider />
                      <Label>% bounties</Label>
                      <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
                        {[20,30,40,50,60].map(p => (
                          <button key={p} onClick={()=>setWCfg(c=>({...c,bpct:p}))} style={{background:wCfg.bpct===p?fmt.color:C.bg2,color:wCfg.bpct===p?C.text:C.muted2,border:`1px solid ${wCfg.bpct===p?fmt.color:C.border}`,borderRadius:9,padding:"8px 12px",fontWeight:700,cursor:"pointer",fontSize:13,fontFamily:"inherit"}}>
                            <div>{p}%</div><div style={{fontSize:10,opacity:.8}}>{f2(wCfg.buyIn*p/100)}€</div>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </Card>
                <Card>
                  <Label>Fitxes inicials</Label><Chips opts={CHIPSETS} value={wCfg.chips} onChange={v=>setWCfg(c=>({...c,chips:v}))} fmt={v=>v>=1000?v/1000+"k":v} /><Divider />
                  <Label>Max. jug/taula</Label><Chips opts={[6,7,8,9]} value={wCfg.maxT} onChange={v=>setWCfg(c=>({...c,maxT:v}))} /><Divider />
                  <Label>Hora inici</Label><Chips opts={[14,15,16,17,18,19,20]} value={wCfg.startH} onChange={v=>setWCfg(c=>({...c,startH:v}))} fmt={v=>v+":00"} /><Divider />
                  <Label>Duracio</Label><Chips opts={[3,4,5,6]} value={wCfg.durH} onChange={v=>setWCfg(c=>({...c,durH:v}))} fmt={v=>v+"h"} /><Divider />
                  <Label>Durada del nivell</Label><Chips opts={[0,10,12,15,20,25,30]} value={wCfg.lvlMins} onChange={v=>setWCfg(c=>({...c,lvlMins:v}))} fmt={v=>v===0?"Auto":v+"min"} />
                  {autoBl[0]&&wCfg.lvlMins===0&&<div style={{fontSize:11,color:C.muted2,marginTop:6}}>Auto: {autoBl[0].mins} min per nivell (mes jugadors per taula = mans mes llargues = nivells mes llargs).</div>}
                </Card>
                {fmt.rebuy && (
                  <Card>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
                      <div><div style={{fontWeight:700,fontSize:14}}>Freezeout</div><div style={{fontSize:11,color:C.muted2}}>Tanca recompres automaticament</div></div>
                      <button onClick={()=>setWCfg(c=>({...c,freeze:!c.freeze}))} style={{background:wCfg.freeze?C.gold:C.bg3,color:wCfg.freeze?C.bg:C.muted,border:`1px solid ${wCfg.freeze?C.gold:C.border}`,borderRadius:20,padding:"7px 16px",fontWeight:700,cursor:"pointer",fontSize:13,fontFamily:"inherit"}}>{wCfg.freeze?"ON":"OFF"}</button>
                    </div>
                    {wCfg.freeze && <><Label>Tancar al nivell</Label><Chips opts={[2,3,4,5,6,7,8]} value={wCfg.freezeLvl} onChange={v=>setWCfg(c=>({...c,freezeLvl:v}))} fmt={v=>"Niv."+v} /></>}
                  </Card>
                )}
                {lobbyPl.length>=2 && (
                  <Card gold>
                    <Label>Resum</Label>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"5px 12px",fontSize:13,marginBottom:12}}>
                      <span style={{color:C.muted}}>Jugadors</span><strong>{lobbyPl.length}</strong>
                      <span style={{color:C.muted}}>Pot premis</span><strong style={{color:C.gold}}>{basePot}€</strong>
                      {fmt.bounty && <><span style={{color:C.muted}}>Bounty/cap</span><strong style={{color:fmt.color}}>{bPHw}€</strong></>}
                    </div>
                    {basePrizes.map((p,i) => <div key={i} style={{display:"flex",justifyContent:"space-between",fontSize:13,marginBottom:4}}><span>{MEDALS[i]||`${i+1}e`}</span><strong style={{color:MCOL[i]||C.muted}}>{p}€</strong></div>)}
                    {previewBl[0] && (
                      <>
                        <Divider />
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                          <Label>Nivells de cegues</Label>
                          <div style={{display:"flex",gap:6}}>
                            {blManual && <Btn small outline onClick={()=>setWBlinds(null)}>Auto</Btn>}
                            <Btn small outline onClick={()=>setWBlEdit(x=>!x)}>{wBlEdit?"✓ Fet":"✏️ Editar"}</Btn>
                          </div>
                        </div>
                        <BlindsEditor levels={previewBl} startH={wCfg.startH} edit={wBlEdit} color={fmt.color} onChange={list=>setWBlinds({sig:blSig,list:list})} />
                        <div style={{fontSize:10,color:C.muted,marginTop:8}}>{blManual?"Editat manualment. ":""}Si canvies la configuracio (jugadors, duracio, hora...), els canvis manuals es perden.</div>
                      </>
                    )}
                  </Card>
                )}
              </>
            <Btn onClick={startSession} gold full>{fmt.emoji} Iniciar Torneig!</Btn>
          </div>
        )}
        <BottomNav screen={screen} go={go} hasSession={!!session} />
      </Page>
    );
  }

  // --------------------------------------------------------------------------
  // PLAYERS
  // --------------------------------------------------------------------------
  if(screen === "players") {
    return (
      <Page>
        <div style={{padding:"22px 0 14px",display:"flex",alignItems:"center",gap:12}}>
          <button onClick={()=>go("home")} style={{background:"none",border:"none",color:C.muted2,fontSize:22,cursor:"pointer",fontFamily:"inherit"}}>←</button>
          <div style={{fontSize:19,fontWeight:800}}>👥 Jugadors</div>
        </div>
        <Card>
          <Label>{pEdit!=null?"Editar":"Nou jugador"}</Label>
          <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:12}}>{EMOJIS.map(e=><button key={e} onClick={()=>setPForm(p=>({...p,emoji:e}))} style={{fontSize:20,background:pForm.emoji===e?C.gold+"22":"transparent",border:`2px solid ${pForm.emoji===e?C.gold:C.border}`,borderRadius:8,padding:"3px 5px",cursor:"pointer",fontFamily:"inherit"}}>{e}</button>)}</div>
          <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:10}}>
            <Field value={pForm.name} onChange={v=>setPForm(p=>({...p,name:v}))} placeholder="Nom" />
          </div>
          <div style={{display:"flex",gap:8}}>
            <Btn onClick={savePl} gold full small>{pEdit!=null?"Guardar":"+ Afegir"}</Btn>
            {pEdit!=null && <Btn small onClick={()=>{setPEdit(null);setPForm({name:"",nick:"",emoji:"😀"});}}>Cancel</Btn>}
          </div>
        </Card>
        <Card>
          <Label>Grup ({pool.length})</Label>
          {pool.length===0 && <div style={{color:C.muted2,textAlign:"center",padding:20}}>Afegeix jugadors del grup.</div>}
          {pool.map((pl,i) => (
            <div key={pl.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 0",borderBottom:i<pool.length-1?`1px solid ${C.border}`:"none"}}>
              <span style={{fontSize:24}}>{pl.emoji}</span>
              <div style={{flex:1}}>
                <div style={{fontWeight:700,fontSize:14}}>{pl.name}</div>
                
              </div>
              <button onClick={()=>{setPForm({name:pl.name,emoji:pl.emoji});setPEdit(pl.id);}} style={{background:"none",border:`1px solid ${C.border}`,color:C.muted2,borderRadius:6,padding:"4px 8px",cursor:"pointer",fontSize:12,fontFamily:"inherit"}}>✏️</button>
              <button onClick={()=>delPl(pl.id)} style={{background:"none",border:"none",color:C.red,cursor:"pointer",fontSize:18,fontFamily:"inherit"}}>✕</button>
            </div>
          ))}
        </Card>
        <BottomNav screen={screen} go={go} hasSession={!!session} />
      </Page>
    );
  }

  // --------------------------------------------------------------------------
  // SESSION — NORMAL
  // --------------------------------------------------------------------------
  if(screen === "session") {
    if(endRec) {
      const s = endRec;
      return (
        <Page>
          <div style={{padding:"28px 0 0",textAlign:"center",marginBottom:20}}>
            <div style={{fontSize:52}}>🏆</div>
            <div style={{fontSize:22,fontWeight:900,color:C.gold,margin:"8px 0 4px"}}>Torneig Finalitzat</div>
            <div style={{color:C.muted2,fontSize:13}}>{s.fmtEmoji} {s.fmtLabel}  -  {s.date}</div>
          </div>
          <Card gold>
            <Label>Classificacio final</Label>
            {(s.winners||[]).map((w,i)=>(
              <div key={i} style={{display:"flex",alignItems:"center",gap:12,padding:"11px 0",borderBottom:i<(s.winners||[]).length-1?`1px solid ${C.border}`:"none"}}>
                <span style={{fontSize:26}}>{"🥇🥈🥉"[i]||`${i+1}e`}</span>
                <span style={{flex:1,fontWeight:700,fontSize:15}}>{w.name}</span>
                <strong style={{color:MCOL[i]||C.muted,fontSize:18}}>{w.ticket?"tiquet":w.prize+"€"}</strong>
              </div>
            ))}
          </Card>
          {((s.damages||0)>0||s.entries)&&(
            <div style={{fontSize:11,color:C.muted2,margin:"-4px 4px 12px",lineHeight:1.6}}>
              {s.entries?s.entries+" entrades  -  "+(s.np||(s.winners||[]).length)+" places premiades (art. 5)":""}
              {(s.damages||0)>0?<div style={{color:C.gold}}>Desperfectes descomptats del pot: {s.damages}€ (art. 2)</div>:null}
              {s.host?<div>Amfitrio: {s.host} (exempt de menjar i beguda)</div>:null}
            </div>
          )}
          {(s.payouts||[]).length>0&&<PayoutsCard rec={s} onToggle={togglePaid} canEdit={isAdmin} />}
          <Card>
            <Label>Si pagueu per transferencia (Bizum)</Label>
            {(s.summary||[]).map((p,i)=>(
              <div key={i} style={{display:"flex",alignItems:"center",gap:8,marginBottom:8,background:C.bg2,borderRadius:10,padding:"10px 13px"}}>
                <span style={{fontSize:18}}>{p.emoji}</span>
                <div style={{flex:1}}><div style={{fontWeight:700,fontSize:13}}>{p.name}</div><div style={{fontSize:11,color:C.muted2}}>{p.spent}€ gastats{p.food?"  -  menjar "+(p.food>0?"+":"")+p.food+"€":""}</div></div>
                <div style={{fontWeight:800,fontSize:15,color:p.net>=0?C.green:C.red}}>{p.net>=0?"+":""}{p.net}€</div>
              </div>
            ))}
            {(s.transfers||[]).length>0 && (
              <>
                <Divider />
                {s.transfers.map((t,i)=>(
                  <div key={i} style={{display:"flex",alignItems:"center",gap:10,marginBottom:8,background:C.bg2,borderRadius:10,padding:"10px 13px"}}>
                    <div style={{flex:1}}><span style={{color:C.red,fontWeight:700}}>{t.from}</span><span style={{color:C.muted2}}> → </span><span style={{color:C.green,fontWeight:700}}>{t.to}</span></div>
                    <strong style={{color:C.gold,fontSize:18}}>{t.amount}€</strong>
                  </div>
                ))}
              </>
            )}
          </Card>

          {/* Estadistiques post-torneig */}
          {(()=>{
            const kf = s.killFeed || s.kills || [];
            // Kills per persona
            const killCount = {};
            kf.forEach(e=>{if(e.killer){killCount[e.killer]=(killCount[e.killer]||0)+1;}});
            const topKiller = Object.entries(killCount).sort((a,b)=>b[1]-a[1])[0];
            // ROI (net / spent * 100)
            const withROI = (s.summary||[]).map(p=>({...p,roi:p.spent>0?Math.round((p.net/p.spent)*100):0})).sort((a,b)=>b.roi-a.roi);
            const bestROI = withROI[0];
            const worstROI = withROI[withROI.length-1];
            if(!topKiller && !bestROI) return null;
            return (
              <Card style={{marginBottom:10}}>
                <Label>Estadistiques</Label>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                  {topKiller&&<div style={{background:C.red+"11",border:`1px solid ${C.red}33`,borderRadius:10,padding:"10px 12px",textAlign:"center"}}>
                    <div style={{fontSize:9,color:C.red,fontWeight:700,letterSpacing:1,marginBottom:4}}>MES LETAL</div>
                    <div style={{fontSize:22}}>{(kf.find(e=>e.killer===topKiller[0])||{}).killerEmoji||"💀"}</div>
                    <div style={{fontWeight:700,fontSize:12,marginTop:2}}>{topKiller[0].replace(/^.+ /,"")}</div>
                    <div style={{fontSize:18,fontWeight:900,color:C.red}}>{topKiller[1]} kills</div>
                  </div>}
                  {bestROI&&bestROI.spent>0&&<div style={{background:C.green+"11",border:`1px solid ${C.green}33`,borderRadius:10,padding:"10px 12px",textAlign:"center"}}>
                    <div style={{fontSize:9,color:C.green,fontWeight:700,letterSpacing:1,marginBottom:4}}>MILLOR ROI</div>
                    <div style={{fontSize:22}}>{bestROI.emoji||"🏆"}</div>
                    <div style={{fontWeight:700,fontSize:12,marginTop:2}}>{bestROI.name}</div>
                    <div style={{fontSize:18,fontWeight:900,color:C.green}}>{bestROI.roi>0?"+":""}{bestROI.roi}%</div>
                  </div>}
                  {s.numPlayers&&<div style={{background:C.bg2,borderRadius:10,padding:"10px 12px",textAlign:"center"}}>
                    <div style={{fontSize:9,color:C.muted,fontWeight:700,letterSpacing:1,marginBottom:4}}>POT TOTAL</div>
                    <div style={{fontSize:22}}>💰</div>
                    <div style={{fontSize:18,fontWeight:900,color:C.gold}}>{s.pot}€</div>
                    <div style={{fontSize:10,color:C.muted}}>{s.numPlayers} jugadors</div>
                  </div>}
                  {worstROI&&worstROI.spent>0&&worstROI.roi<0&&<div style={{background:C.bg2,borderRadius:10,padding:"10px 12px",textAlign:"center"}}>
                    <div style={{fontSize:9,color:C.muted,fontWeight:700,letterSpacing:1,marginBottom:4}}>PITJOR ROI</div>
                    <div style={{fontSize:22}}>{worstROI.emoji||"😢"}</div>
                    <div style={{fontWeight:700,fontSize:12,marginTop:2}}>{worstROI.name}</div>
                    <div style={{fontSize:18,fontWeight:900,color:C.muted}}>{worstROI.roi}%</div>
                  </div>}
                </div>
              </Card>
            );
          })()}
          <Btn onClick={()=>go("home")} gold full>🏠 Tornar a l'inici</Btn>
          <BottomNav screen="session" go={go} hasSession={false} />
        </Page>
      );
    }

    if(!session) {
      return (
        <Page>
          <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"70vh",gap:16,textAlign:"center"}}>
            <div style={{fontSize:48}}>🃏</div>
            <div style={{color:C.muted2}}>No hi ha cap sessio activa</div>
            <Btn onClick={()=>go("new")} gold>+ Nou Torneig</Btn>
          </div>
          <BottomNav screen="session" go={go} hasSession={false} />
        </Page>
      );
    }

    const {fmt,pot,np,prizes,money,entries,active,pendingR,bl,nextBl,pct,totalBC,mystPool} = SC;
    const foodSel = session.foodContrib || session.players.filter(p=>p.name!==session.hostName).map(p=>p.name);
    const foodN = foodSel.filter(n=>n!==session.hostName).length;
    const tableLabel = id => { const tt = (session.tables||[]).find(x=>x.seats.some(sp=>sp.id===id)); return tt ? tt.id : null; };
    if(session.kind === "hu") {
      const br = session.bracket;
      const nameOf = id => { const p = session.players.find(x => x.id === id); return p ? p.name : "-"; };
      const emojiOf = id => { const p = session.players.find(x => x.id === id); return p ? p.emoji : ""; };
      const hm = sessionMoney({...session, fixedNp:3, splits:[0.5, 0.3, 0.2]});
      const hdone = huFinished(br);
      const curR = huCurrentRound(br);
      return (
        <Page>
          {clockNote&&<div style={{background:C.gold+"22",border:"1px solid "+C.gold,borderRadius:10,padding:"8px 12px",margin:"8px 0",fontSize:12,color:C.gold,fontWeight:700}}>🕒 {clockNote}</div>}
          <div style={{padding:"14px 0 8px",display:"flex",alignItems:"center",gap:10}}>
            <button onClick={()=>go("event")} style={{background:"none",border:"none",color:C.muted2,fontSize:22,cursor:"pointer",fontFamily:"inherit"}}>←</button>
            <div style={{flex:1}}><div style={{fontSize:9,color:C.muted,letterSpacing:2,textTransform:"uppercase"}}>{session.date}</div><div style={{fontSize:17,fontWeight:800}}>{session.name}</div></div>
            <button onClick={()=>{setTvSlot("_open");setScreen("tv");}} style={{background:C.bg2,border:"1px solid "+C.border,borderRadius:8,padding:"4px 9px",cursor:"pointer",fontSize:16,fontFamily:"inherit"}}>📺</button>
          </div>
          <div style={{background:C.bg1,border:"1px solid "+C.border,borderRadius:16,padding:16,marginBottom:12,textAlign:"center"}}>
            <div style={{fontSize:10,color:C.muted,letterSpacing:2,textTransform:"uppercase"}}>{br ? huRoundName(br, curR) : "Inscripcio oberta"} - nivell {bl.level} de {session.blinds.length}</div>
            <div style={{fontSize:44,fontWeight:900,fontFamily:"monospace",color:session.timeLeft<30?C.red:C.text}}>{fmt_t(session.timeLeft)}</div>
            <div style={{fontSize:26,fontWeight:900,color:C.gold}}>{bl.sb}/{bl.bb}</div>
            {nextBl&&<div style={{fontSize:11,color:C.muted2}}>Proper: {nextBl.sb}/{nextBl.bb}</div>}
            {isAdmin&&br&&(
              <div style={{display:"flex",gap:6,justifyContent:"center",marginTop:10,flexWrap:"wrap"}}>
                <Btn small gold onClick={()=>upSess(s=>({...s,running:!s.running,ts:Date.now()}))}>{session.running?"⏸ Pausa":"▶ Continua"}</Btn>
                <Btn small outline onClick={()=>huRestartClock(true)}>Iniciar ronda</Btn>
                <Btn small outline onClick={()=>upSess(s=>{const nl=Math.max(0,s.curLvl-1);return {...s,curLvl:nl,timeLeft:s.blinds[nl].mins*60};})}>Nivell -</Btn>
                <Btn small outline onClick={()=>upSess(s=>{const nl=Math.min(s.curLvl+1,s.blinds.length-1);return {...s,curLvl:nl,timeLeft:s.blinds[nl].mins*60};})}>Nivell +</Btn>
              </div>
            )}
          </div>
          <Card>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><Label>Premis (1r, 2n i 3r)</Label><strong style={{color:C.gold}}>{hm.net}€</strong></div>
            <div style={{fontSize:11,color:C.muted2,marginBottom:8}}>{session.players.length} jugadors x {session.buyIn}€ - repartiment 50 / 30 / 20</div>
            {hm.prizes.map((p,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",fontSize:14,padding:"3px 0"}}><span>{MEDALS[i]}</span><strong style={{color:MCOL[i]||C.muted}}>{p}€</strong></div>)}
          </Card>
          {!br&&isAdmin&&(
            <div style={{background:C.bg1,border:"1px solid "+C.green,borderRadius:12,padding:"12px 14px",marginBottom:12}}>
              <Label>➕ Inscriure jugador</Label>
              <div style={{display:"flex",gap:8,marginBottom:8}}>
                <select value={regSel} onChange={e=>setRegSel(e.target.value)} style={{...S.input,flex:1}}>
                  <option value="">Escull jugador...</option>
                  {pool.filter(pp=>!session.players.find(p=>p.id===pp.id)).map(pp=><option key={pp.id} value={pp.id}>{pp.emoji} {pp.name}</option>)}
                </select>
                <Btn small gold onClick={()=>{const pp=pool.find(x=>String(x.id)===String(regSel)); if(pp){registerPlayer(pp);setRegSel("");}}}>Inscriure</Btn>
              </div>
              <div style={{display:"flex",gap:8}}>
                <input value={regName} onChange={e=>setRegName(e.target.value)} placeholder="Jugador nou" style={{...S.input,flex:1}} />
                <Btn small outline onClick={quickRegister}>+ Nou</Btn>
              </div>
            </div>
          )}
          {!br&&(
            <Card>
              <Label>Inscrits ({session.players.length})</Label>
              {session.players.map(p=>(
                <div key={p.id} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 0"}}>
                  <span style={{fontSize:18}}>{p.emoji}</span><span style={{flex:1,fontWeight:700}}>{p.name}</span>
                  {isAdmin&&<button onClick={()=>upSess(s=>({...s,players:s.players.filter(x=>x.id!==p.id)}))} style={{background:"none",border:"none",color:C.red,cursor:"pointer",fontSize:16,fontFamily:"inherit"}}>✕</button>}
                </div>
              ))}
              {isAdmin&&<div style={{marginTop:10}}><Btn gold full disabled={session.players.length<4} onClick={huDraw}>🎲 Sortejar quadre i tancar inscripcio</Btn><div style={{fontSize:10,color:C.muted,marginTop:6,textAlign:"center"}}>Minim 4 jugadors. Si no son potencia de 2, els byes es sortegen.</div></div>}
            </Card>
          )}
          {br&&(
            <Card>
              <Label>Quadre eliminatori</Label>
              <BracketView br={br} players={session.players} baseH={wide?80:76} fs={13} canEdit={isAdmin} onWin={huWin} />
            </Card>
          )}
          {br&&br.third&&(
            <Card>
              <Label>Partit pel 3r lloc</Label>
              <div style={{background:C.bg2,borderRadius:10,padding:"8px 12px"}}>
                {[br.third.a, br.third.b].map((id,k)=>(
                  <div key={k} style={{display:"flex",alignItems:"center",gap:8,padding:"4px 0"}}>
                    <span style={{fontSize:18}}>{emojiOf(id)}</span>
                    <span style={{flex:1,fontWeight:br.third.w===id?800:600,color:br.third.w?(br.third.w===id?C.green:C.muted):C.text}}>{nameOf(id)}</span>
                    {isAdmin&&!br.third.w&&<Btn small gold onClick={()=>huWin("third",0,id)}>Guanya</Btn>}
                    {isAdmin&&br.third.w===id&&<button onClick={()=>huWin("third",0,null)} style={{background:"none",border:"none",color:C.muted,cursor:"pointer",fontSize:11,fontFamily:"inherit"}}>desfer</button>}
                  </div>
                ))}
              </div>
            </Card>
          )}
          {isAdmin&&hdone&&<Btn gold full onClick={endTournament}>🏁 Finalitzar Heads-Up i pagar</Btn>}
          <BottomNav screen="session" go={go} hasSession={true} />
        </Page>
      );
    }

    const timerRed = session.timeLeft < 60;
    const TABS = session.evSlot
      ? [["table","🃏"],["tables","🪑"],["blinds","👁"],["timer","⏱"]]
      : [["table","🃏"],["tables","🪑"],["elims","💀"],["kills","🔪"],["blinds","👁"],["timer","⏱"]];
    const rtab = (wide && tab==="table") ? "tables" : tab;
    const needsEnv = active.length===1 && fmt.id==="mystery" && mystPool.length>0;

    return (
      <Page full>
        {clockNote&&<div style={{background:C.gold+"22",border:"1px solid "+C.gold,borderRadius:10,padding:"8px 12px",margin:"8px 0",fontSize:12,color:C.gold,fontWeight:700}}>🕒 {clockNote}</div>}
        <div style={{padding:"18px 0 10px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{fontSize:9,color:C.muted,letterSpacing:2,textTransform:"uppercase"}}>{session.number?"#"+session.number+"  -  ":""}{session.date}{seasonOf(session.date)?"  -  "+seasonOf(session.date).label:""}</div>
            <div style={{fontSize:16,fontWeight:800,marginTop:2}}>{session.name}</div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <button onClick={()=>{setTvSlot("_open");setScreen("tv");}} title="Pantalla de retransmissio" style={{background:C.bg2,border:"1px solid "+C.border,borderRadius:8,padding:"4px 9px",cursor:"pointer",fontSize:16,fontFamily:"inherit"}}>📺</button>
            <Badge label={fmt.emoji+" "+fmt.label} color={fc} />
          </div>
        </div>
        <div style={{display:"flex",gap:5,marginBottom:14,position:"sticky",top:0,background:C.bg,zIndex:10,paddingBottom:8,paddingTop:4}}>
          {TABS.map(([t,l]) => {
            const badge = t==="elims" && pendingR.length>0;
            return (
              <button key={t} onClick={()=>setTab(t)} style={{flex:1,padding:"9px 0",background:tab===t?fc:C.bg1,color:tab===t?C.bg:C.muted,border:`1px solid ${tab===t?fc:C.border}`,borderRadius:9,fontWeight:700,cursor:"pointer",fontSize:12,fontFamily:"inherit",position:"relative"}}>
                {l}{badge&&<span style={{position:"absolute",top:3,right:3,width:7,height:7,background:C.gold,borderRadius:"50%"}}/>}
              </button>
            );
          })}
        </div>

        {needMerge(session) && <div style={{background:C.gold+"18",border:"2px solid " + C.gold,borderRadius:14,padding:"10px 14px",marginBottom:12,fontSize:13}}>
          <div style={{fontWeight:800,color:C.gold}}>{isBreakNow(session) ? "Descans: es poden desfer taules" : "Taules a refer al proper descans"}</div>
          <div style={{color:C.muted2,fontSize:12,margin:"4px 0"}}>Ara hi ha {(session.tables||[]).filter(t=>t.seats.length>0).length} taules per {session.players.filter(p=>p.active&&!p.pendingR).length} jugadors vius.</div>
          {isAdmin && isBreakNow(session) && <button onClick={()=>upSess(s=>{const rb=rebalanceFull(s.tables||[],[],s.maxT);const tm={id:Date.now(),msg:"Descans: es refan les taules",moves:rb.moves,broken:rb.broken,ts:Date.now(),dismissed:false};return {...s,tables:rb.tables,tableMoves:tm,moveLog:[tm,...(s.moveLog||[])].slice(0,12)};})} style={{background:C.gold,color:"#000",border:"none",borderRadius:8,padding:"6px 14px",cursor:"pointer",fontWeight:800,fontSize:12,fontFamily:"inherit"}}>Refer taules ara</button>}
        </div>}
        {session.tableMoves && !session.tableMoves.dismissed && <TableMovesCard tm={session.tableMoves} canEdit={isAdmin} onClose={()=>upSess(s=>({...s,tableMoves:{...s.tableMoves,dismissed:true}}))} />}
        <div style={wide?{display:"grid",gridTemplateColumns:"minmax(0,1fr) minmax(0,1fr)",gap:24,alignItems:"start"}:{}}>
        <div>
        {(tab==="table"||wide) && (
          <div>
            <div style={{background:C.bg2,border:`1px solid ${C.goldD}`,borderRadius:16,padding:16,marginBottom:12,textAlign:"center"}}>
              <div style={{fontSize:9,color:C.gold,letterSpacing:2,marginBottom:4}}>{session.kind==="sat"?"POT DEL SATEL.LIT":"POT  -  "+np+" "+(np===1?"PREMI":"PREMIS")+(session.rebuyOpen?" (PROVISIONAL)":"")}</div>
              <div style={{fontSize:38,fontWeight:900,color:C.gold}}>{session.kind==="sat"?money.cashIn:money.net}€</div>
              <div style={{fontSize:10,color:C.muted2,marginTop:2}}>{entries} entrades{money.dmg>0?"  -  desperfectes -"+money.dmg+"€":""}{money.trophy>0?"  -  trofeu campio -"+money.trophy+"€":""}{session.rebuyOpen?"  -  les places es fixen en tancar recompres":""}</div>
              <div style={{display:"flex",justifyContent:"center",gap:16,marginTop:10}}>
                {session.kind!=="sat"&&prizes.map((p,i)=><div key={i} style={{textAlign:"center"}}><div style={{fontSize:18}}>{"🥇🥈🥉"[i]||`${i+1}e`}</div><div style={{fontWeight:700,color:MCOL[i]||C.muted,fontSize:14}}>{p}€</div></div>)}
              </div>
              {fmt.bounty && <div style={{marginTop:8,fontSize:12,color:fc,borderTop:`1px solid ${C.border}`,paddingTop:8}}>Bounties: <strong>{totalBC}€</strong></div>}
            </div>

            {/* Grafic evolucio del pot en temps real */}
            {fmt.rebuy && (()=>{
              const entries = session.players.reduce((a,p)=>a+(1+(p.rebuys||0)),0);
              const baseEntries = session.players.length;
              const rcost = session.rebuyCost != null ? session.rebuyCost : session.buyIn;
              const maxPot = money.cashIn;
              const basePot2 = money.cashIn - session.players.reduce((a,p)=>a+(p.rebuys||0),0) * rcost;
              const rebuyPot = f2(maxPot - basePot2);
              const pct2 = basePot2 > 0 ? Math.round((pot / maxPot)*100) : 100;
              const totalRebuys = session.players.reduce((a,p)=>a+(p.rebuys||0),0);
              return (
                <div style={{background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:"10px 14px",marginBottom:12}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                    <div style={{fontSize:10,color:C.muted,fontWeight:700}}>POT EN TEMPS REAL</div>
                    <div style={{fontSize:10,color:C.muted2}}>{totalRebuys} recompres</div>
                  </div>
                  <div style={{position:"relative",height:18,background:C.bg3,borderRadius:9,overflow:"hidden",marginBottom:4}}>
                    <div style={{position:"absolute",left:0,top:0,bottom:0,width:`${Math.min(100,pct2)}%`,background:`linear-gradient(90deg,${C.goldD},${C.gold})`,borderRadius:9,transition:"width .5s ease"}}/>
                    {rebuyPot>0&&<div style={{position:"absolute",left:`${Math.min(100,Math.round((basePot2/maxPot)*100))}%`,top:0,bottom:0,width:`${Math.min(100-Math.round((basePot2/maxPot)*100),Math.round((rebuyPot/maxPot)*100))}%`,background:"linear-gradient(90deg,#f97316,#ef4444)",borderRadius:"0 9px 9px 0",transition:"width .5s ease"}}/>}
                  </div>
                  <div style={{display:"flex",justifyContent:"space-between",fontSize:10,color:C.muted2}}>
                    <span style={{color:C.gold}}>Base {basePot2}€</span>
                    {rebuyPot>0&&<span style={{color:"#f97316"}}>+{rebuyPot}€ recompres</span>}
                    <span>Total {pot}€</span>
                  </div>
                </div>
              );
            })()}
            <div style={{display:"flex",gap:8,marginBottom:12}}>
              <div onClick={()=>setTab("blinds")} style={{flex:1,background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:"10px 12px",cursor:"pointer"}}>
                <div style={{fontSize:9,color:C.muted,textTransform:"uppercase",marginBottom:2}}>{bl.brk?"Descans":"Niv."+bl.level}</div>
                <div style={{fontWeight:800,color:bl.brk?C.green:C.gold,fontSize:15}}>{bl.brk?"☕ "+bl.mins+" min":bl.sb+"/"+bl.bb}</div>
              </div>
              <div onClick={()=>setTab("timer")} style={{flex:1,background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:"10px 12px",cursor:"pointer",textAlign:"center"}}>
                <div style={{fontSize:9,color:C.muted,textTransform:"uppercase",marginBottom:2}}>Temps</div>
                <div style={{fontWeight:800,color:timerRed?C.red:C.text,fontSize:20}}>{fmt_t(session.timeLeft)}</div>
                <div style={{fontSize:10,color:session.running?C.green:C.muted2}}>{session.running?"▶ En marxa":"⏸ Aturat"}</div>
              </div>
            </div>
            {fmt.rebuy && (
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:"10px 14px",marginBottom:12}}>
                <div><span style={{fontWeight:600,fontSize:13}}>Recompres </span><Badge label={session.rebuyOpen?"Obertes":"Tancades"} color={session.rebuyOpen?C.green:C.red} /></div>
                {session.rebuyOpen && isAdmin && <Btn small outline onClick={closeRebuys}>Tancar</Btn>}
              </div>
            )}
            {session.kind==="sat" && (
              <div style={{background:C.green+"18",border:"1px solid "+C.green,borderRadius:12,padding:"12px 14px",marginBottom:12,textAlign:"center"}}>
                <div style={{fontSize:11,color:C.green,fontWeight:800,letterSpacing:2}}>🎟 TIQUETS PEL MAIN EVENT</div>
                <div style={{fontSize:30,fontWeight:900,color:C.green}}>{Math.floor(money.cashIn/10)}</div>
                <div style={{fontSize:11,color:C.muted2}}>Pot: {money.cashIn}€ (1 tiquet per cada 10€). Acaba quan en queden {Math.floor(money.cashIn/10)}; tot el pot passa al Main Event.</div>
                {isAdmin && !session.rebuyOpen && Math.floor(money.cashIn/10)>0 && active.length<=Math.floor(money.cashIn/10) && <div style={{marginTop:10}}><Btn gold full onClick={endTournament}>🎟 Finalitzar satel.lit i donar els tiquets</Btn></div>}
              </div>
            )}
            {isAdmin && session.rebuyOpen && session.evSlot && (
              <div style={{background:C.bg1,border:"1px solid "+C.green,borderRadius:12,padding:"12px 14px",marginBottom:12}}>
                <Label>➕ Inscriure jugador (registre obert)</Label>
                <div style={{display:"flex",gap:8,marginBottom:8}}>
                  <select value={regSel} onChange={e=>setRegSel(e.target.value)} style={{...S.input,flex:1}}>
                    <option value="">Escull jugador...</option>
                    {pool.filter(pp=>!session.players.find(p=>p.id===pp.id)).map(pp=><option key={pp.id} value={pp.id}>{pp.emoji} {pp.name}</option>)}
                  </select>
                  <Btn small gold onClick={()=>{const pp=pool.find(x=>String(x.id)===String(regSel)); if(pp){registerPlayer(pp);setRegSel("");}}}>Inscriure</Btn>
                </div>
                <div style={{display:"flex",gap:8}}>
                  <input value={regName} onChange={e=>setRegName(e.target.value)} placeholder="Jugador nou" style={{...S.input,flex:1}} />
                  <Btn small outline onClick={quickRegister}>+ Nou</Btn>
                </div>
              </div>
            )}
            {isAdmin && (
              <div style={{background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:"12px 14px",marginBottom:12}}>
                <Label>Estatuts: desperfectes i despeses</Label>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
                  <div>
                    <div style={{fontSize:11,color:C.muted2,marginBottom:4}}>Desperfectes (€)</div>
                    <input type="number" inputMode="decimal" min="0" step="1" value={session.damages===undefined?"":session.damages} onChange={e=>upSess(s=>({...s,damages:e.target.value}))} placeholder="0" style={{...S.input}} />
                  </div>
                  <div>
                    <div style={{fontSize:11,color:C.muted2,marginBottom:4}}>Menjar/beguda (€)</div>
                    <input type="number" inputMode="decimal" min="0" step="1" value={session.foodTotal===undefined?"":session.foodTotal} onChange={e=>upSess(s=>({...s,foodTotal:e.target.value}))} placeholder="0" style={{...S.input}} />
                  </div>
                </div>
                <div style={{fontSize:11,color:C.muted2,marginBottom:4}}>Qui ha pagat el menjar/beguda</div>
                <select value={session.foodPayer||""} onChange={e=>upSess(s=>({...s,foodPayer:e.target.value}))} style={{...S.input,marginBottom:8}}>
                  <option value="">-</option>
                  {session.players.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
                <div style={{fontSize:11,color:C.muted2,marginBottom:4}}>Qui hi col.labora ({foodN}){num(session.foodTotal)>0&&foodN>0?"  -  ~"+Math.round(num(session.foodTotal)/foodN)+"€ cadascu":""}</div>
                <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:8}}>
                  {session.players.map(p=>{
                    const isHost = p.name===session.hostName;
                    const on = !isHost && foodSel.indexOf(p.name)>=0;
                    return (
                      <button key={p.id} disabled={isHost} onClick={()=>upSess(s=>{const cur=s.foodContrib||s.players.filter(x=>x.name!==s.hostName).map(x=>x.name);const nx=cur.indexOf(p.name)>=0?cur.filter(n=>n!==p.name):cur.concat([p.name]);return {...s,foodContrib:nx};})} style={{padding:"6px 10px",borderRadius:8,cursor:isHost?"default":"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700,opacity:isHost?.5:1,background:on?C.green+"22":C.bg2,color:on?C.green:C.muted2,border:"1px solid "+(on?C.green:C.border)}}>{on?"✓ ":""}{p.name}{isHost?" (amfitrio)":""}</button>
                    );
                  })}
                </div>
                {fmt.bounty&&(
                  <div>
                    <div style={{fontSize:11,color:C.muted2,marginBottom:4}}>Bounties sense cobrar (sobrant del pot)</div>
                    <select value={session.leftoverTo||"winner"} onChange={e=>upSess(s=>({...s,leftoverTo:e.target.value}))} style={{...S.input,marginBottom:8}}>
                      <option value="winner">Van al guanyador</option>
                      <option value="itm">Es reparteixen entre els premiats</option>
                      <option value="pot">Es queden al pot comu</option>
                    </select>
                  </div>
                )}
                <div style={{fontSize:11,color:C.muted2,marginBottom:4}}>Amfitrio (exempt de menjar/beguda)</div>
                <select value={session.hostName||""} onChange={e=>upSess(s=>({...s,hostName:e.target.value}))} style={{...S.input}}>
                  <option value="">Cap</option>
                  {session.players.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
                {num(session.damages)>money.pot&&<div style={{marginTop:8,fontSize:11,color:C.red}}>El dany supera el pot: s'hi destina tot el pot i la Junta decidira com liquidar la diferencia (art. 2).</div>}
                {num(session.foodTotal)>0&&!session.foodPayer&&<div style={{marginTop:8,fontSize:11,color:C.gold}}>Indica qui ha pagat el menjar perque es reparteixi a la liquidacio.</div>}
              </div>
            )}
            <Label>En joc ({active.length})</Label>
            {session.players.map((p,i) => !p.active ? null : (
              <div key={i} style={{background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:"11px 13px",display:"flex",alignItems:"center",gap:10,marginBottom:7}}>
                <span style={{fontSize:26,flexShrink:0}}>{p.emoji}</span>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:14}}>{p.name}{(session.tables||[]).length>1&&tableLabel(p.id)!=null&&<span style={{marginLeft:6,fontSize:10,color:C.gold,fontWeight:700}}>T{tableLabel(p.id)}</span>}</div>
                  {fmt.bounty && <div style={{fontSize:11,color:fc,marginTop:1}}>
                    {fmt.id==="bounty"&&`💀 ${f2(p.bounty||0)}€`}
                    {fmt.id==="mystery"&&`🎭 ${f2(p.bounty||0)}€`}
                    {(p.cashed||0)>0&&<span style={{color:C.gold,marginLeft:8}}>+{f2(p.cashed)}€</span>}
                  </div>}
                </div>
                {fmt.rebuy && session.rebuyOpen && (
                  <div style={{display:"flex",alignItems:"center",gap:5}}>
                    <button onClick={()=>upSess(s=>{const pl=[...s.players];if(pl[i].rebuys>0)pl[i]={...pl[i],rebuys:pl[i].rebuys-1};return{...s,players:pl};})} style={{background:C.bg3,color:C.muted2,border:`1px solid ${C.border}`,borderRadius:6,width:28,height:28,cursor:"pointer",fontFamily:"inherit",fontSize:16}}>−</button>
                    <span style={{minWidth:18,textAlign:"center",fontSize:13,color:p.rebuys>0?C.gold:C.muted}}>{p.rebuys||0}</span>
                    <button onClick={()=>upSess(s=>{const pl=[...s.players];pl[i]={...pl[i],rebuys:(pl[i].rebuys||0)+1};return{...s,players:pl};})} style={{background:C.bg3,color:C.muted2,border:`1px solid ${C.border}`,borderRadius:6,width:28,height:28,cursor:"pointer",fontFamily:"inherit",fontSize:16}}>+</button>
                  </div>
                )}
                {isAdmin && <button onClick={()=>setConf({vi:i})} style={{background:C.red+"22",color:C.red,border:`1px solid ${C.red}44`,borderRadius:8,padding:"6px 10px",fontWeight:700,cursor:"pointer",fontSize:12,flexShrink:0,fontFamily:"inherit"}}>✕</button>}
              </div>
            ))}
            {session.evSlot && session.rebuyOpen && pendingR.length>0 && (
              <div style={{marginBottom:14}}>
                <Label>Pendents de recompra</Label>
                {pendingR.map(p=>{ const pi = session.players.findIndex(pl=>pl.id===p.id); return (
                  <div key={p.id} style={{background:C.bg2,border:`2px dashed ${C.gold}66`,borderRadius:12,padding:"10px 14px",display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                    <span style={{fontSize:22,opacity:.7}}>{p.emoji}</span>
                    <div style={{flex:1,fontWeight:700,color:C.muted2}}>{p.name}</div>
                    {isAdmin&&<Btn small gold onClick={()=>doRebuy(pi)}>♻ Recompra</Btn>}
                  </div>
                ); })}
              </div>
            )}
            {!session.evSlot && session.players.filter(p=>!p.active&&!p.pendingR).length>0 && (
              <div style={{marginBottom:14}}>
                <Label>Eliminats</Label>
                {session.players.filter(p=>!p.active&&!p.pendingR).sort((a,b)=>(a.finishPos||999)-(b.finishPos||999)).map((p,i)=>{
                  const prize=p.finishPos&&p.finishPos<=np?prizes[p.finishPos-1]:null;
                  return (
                    <div key={i} style={{background:C.bg2,border:`1px solid ${C.border}`,borderRadius:10,padding:"8px 13px",display:"flex",alignItems:"center",gap:8,opacity:.6,marginBottom:5}}>
                      <span style={{fontSize:14,color:C.muted,width:26}}>{p.finishPos?("🥇🥈🥉"[p.finishPos-1]||"#"+p.finishPos):"—"}</span>
                      <span style={{fontSize:20}}>{p.emoji}</span>
                      <span style={{flex:1,color:C.muted2,fontSize:13}}>{p.name}</span>
                      {p.rebuys>0&&<Badge label={p.rebuys+"R"} color={C.muted}/>}
                      {prize!=null&&<Badge label={prize+"€"} color={MCOL[p.finishPos-1]||C.muted}/>}
                    </div>
                  );
                })}
              </div>
            )}
            {needsEnv && isAdmin && <Card style={{border:`1px solid ${C.purple}`}}><Label>🎭 Guanyador obre sobre!</Label><Btn gold full onClick={()=>{const wi=session.players.findIndex(p=>p.active);setEnvModal({ki:wi,vi:wi,selfDraw:true});}}>Obrir</Btn></Card>}
            {active.length===1 && !needsEnv && isAdmin && session.kind!=="sat" && <Btn onClick={endTournament} gold full>🏁 Finalitzar Torneig</Btn>}
          </div>
        )}

        </div>
        <div>
        {rtab==="tables" && (
          <div>
            {(session.moveLog||[]).length>0 && (
              <Card>
                <Label>Historial de moviments de taules</Label>
                {(session.moveLog||[]).map(m=>(
                  <div key={m.id} style={{fontSize:11,color:C.muted2,padding:"4px 0",borderBottom:"1px solid "+C.border}}>
                    <div style={{fontWeight:700,color:C.text}}>{m.msg}</div>
                    {m.moves.map(x=><div key={x.id}>{x.emoji} {x.name}: Taula {x.from} {"->"} Taula {x.to} (seient {x.seat})</div>)}
                    {m.broken.map(id=><div key={"b"+id} style={{color:C.red}}>Taula {id} desfeta</div>)}
                  </div>
                ))}
              </Card>
            )}
            {/* Mystery Bounty: pool de sobres */}
            {fmt.id==="mystery" && (
              <Card style={{border:`1px solid ${C.purple}55`,marginBottom:12}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                  <div>
                    <div style={{fontWeight:800,fontSize:14,color:C.purple}}>🎭 Mystery Bounty Pool</div>
                    <div style={{fontSize:11,color:C.muted2}}>
                      Total: <strong style={{color:C.gold}}>{f2(session.bountyPoolTotal||0)}€</strong>
                      {session.rebuyOpen
                        ? <span style={{color:C.green,marginLeft:8}}>• Recompres obertes</span>
                        : <span style={{color:C.red,marginLeft:8}}>• {mystPool.length} sobres disponibles</span>
                      }
                    </div>
                  </div>
                </div>

                {session.rebuyOpen ? (
                  <div style={{background:C.purple+"11",borderRadius:10,padding:"10px 12px",fontSize:12,color:C.muted2}}>
                    Els sobres es generaran automticament quan es tanquin les recompres.
                  </div>
                ) : mystPool.length > 0 ? (
                  <div>
                    {/* Breakdown per tiers */}
                    {(()=>{
                      const sorted = [...mystPool].sort((a,b)=>b-a);
                      const avg = f2((session.bountyPoolTotal||0)/mystPool.length);
                      const big  = sorted.filter(v=>v>avg*1.6);
                      const med  = sorted.filter(v=>v>=avg*0.85&&v<=avg*1.6);
                      const sml  = sorted.filter(v=>v<avg*0.85);
                      return(
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6,marginBottom:10}}>
                          {[["💰 Gran",big,"#ffd700"],["🪙 Mitja",med,"#a855f7"],["📦 Petit",sml,"#6b7280"]].map(([l,arr,col])=>(
                            arr.length>0&&<div key={l} style={{background:col+"11",border:`1px solid ${col}33`,borderRadius:9,padding:"8px 10px",textAlign:"center"}}>
                              <div style={{fontSize:10,color:col,fontWeight:700,marginBottom:4}}>{l}</div>
                              {arr.map((v,i)=><div key={i} style={{fontWeight:800,fontSize:14,color:col}}>{v}€</div>)}
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                    {/* Llista de sobres (numerats, valor ocult fins obrir) */}
                    <div style={{fontSize:10,color:C.muted,fontWeight:700,marginBottom:6,letterSpacing:1}}>SOBRES DISPONIBLES ({mystPool.length})</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                      {mystPool.map((v,i)=>(
                        <div key={i} style={{background:C.purple+"22",border:`1px solid ${C.purple}44`,borderRadius:8,padding:"6px 10px",fontSize:12,fontWeight:700,color:C.purple}}>
                          ✉️ #{i+1}    {v}€
                        </div>
                      ))}
                    </div>
                    {isAdmin&&<div style={{marginTop:8}}><button onClick={()=>upSess(s=>({...s,mystPool:mystEnvelopes(s.bountyPoolTotal||0,mystPool.length)}))} style={{background:"none",border:`1px dashed ${C.purple}`,color:C.purple,borderRadius:8,padding:"6px 14px",cursor:"pointer",fontSize:11,fontFamily:"inherit",width:"100%"}}>🔀 Regenerar sobres</button></div>}
                  </div>
                ) : null}
              </Card>
            )}

            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
              <Label>{(session.tables||[]).length} taules</Label>
              {isAdmin && <Btn small outline onClick={()=>upSess(s=>({...s,tables:drawTables(s.players.filter(p=>p.active),s.maxT)}))}>🔀 Nou sorteig</Btn>}
            </div>
            {(session.tables||[]).map(t=>(
              <Card key={t.id}>
                <div style={{fontWeight:700,fontSize:15,color:C.gold,marginBottom:10}}>Taula {t.id}</div>
                {t.seats.map((s,i)=>(
                  <div key={i} style={{display:"flex",alignItems:"center",gap:8,fontSize:13,padding:"5px 0",borderBottom:i<t.seats.length-1?`1px solid ${C.border}`:"none"}}>
                    <span style={{color:C.muted,fontSize:11,width:18}}>#{i+1}</span>
                    <span style={{fontSize:18}}>{s.emoji}</span>
                    <span style={{flex:1,fontWeight:600}}>{s.name}</span>
                  </div>
                ))}
              </Card>
            ))}
          </div>
        )}

        {rtab==="elims" && (
          <div>
            {pendingR.length===0&&!session.rebuyOpen&&<div style={{color:C.muted2,textAlign:"center",padding:40}}><div style={{fontSize:40,marginBottom:10}}>✅</div>Cap eliminat pendent</div>}
            {session.rebuyOpen&&pendingR.length>0&&(
              <div style={{marginBottom:16}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}><Label>Pendents de recompra</Label><Badge label="Recompra oberta" color={C.green}/></div>
                {pendingR.map(p=>{const pi=session.players.findIndex(pl=>pl.id===p.id);return(
                  <div key={p.id} style={{background:C.bg2,border:`2px dashed ${C.gold}66`,borderRadius:14,padding:"14px 16px",display:"flex",alignItems:"center",gap:12,marginBottom:10}}>
                    <span style={{fontSize:26,opacity:.7}}>{p.emoji}</span>
                    <div style={{flex:1}}><div style={{fontWeight:700,fontSize:15,color:C.muted2}}>{p.name}</div>{p.killedBy&&<div style={{fontSize:11,color:C.muted}}>per {p.killedBy}</div>}</div>
                    {isAdmin&&<Btn small gold onClick={()=>doRebuy(pi)}>♻ Recompra</Btn>}
                  </div>
                );})}
              </div>
            )}
            {!session.rebuyOpen&&<div style={{background:C.red+"11",border:`1px solid ${C.red}33`,borderRadius:12,padding:"10px 14px",marginBottom:14,display:"flex",alignItems:"center",gap:10}}><span>🔒</span><span style={{fontSize:12,color:C.muted2}}>Recompres <strong style={{color:C.red}}>tancades</strong></span></div>}
            {session.players.filter(p=>!p.active&&!p.pendingR).length>0&&(
              <div>
                <Label>Eliminats definitius</Label>
                {session.players.filter(p=>!p.active&&!p.pendingR).sort((a,b)=>(a.finishPos||999)-(b.finishPos||999)).map((p,i)=>{
                  const prize=p.finishPos&&p.finishPos<=np?prizes[p.finishPos-1]:null;
                  return(<div key={i} style={{background:C.bg2,border:`1px solid ${C.border}`,borderRadius:10,padding:"8px 13px",display:"flex",alignItems:"center",gap:8,opacity:.5,marginBottom:5}}><span style={{fontSize:14,color:C.muted,width:26}}>{p.finishPos?("🥇🥈🥉"[p.finishPos-1]||"#"+p.finishPos):"—"}</span><span style={{fontSize:20}}>{p.emoji}</span><span style={{flex:1,color:C.muted2,fontSize:13}}>{p.name}</span>{prize!=null&&<Badge label={prize+"€"} color={MCOL[(p.finishPos||1)-1]||C.muted}/>}</div>);
                })}
              </div>
            )}
          </div>
        )}

        {rtab==="kills" && (
          <div>
            <Label>Kill Feed ({(session.killFeed||[]).length})</Label>
            {(session.killFeed||[]).length===0&&<div style={{color:C.muted2,textAlign:"center",padding:40}}>Cap eliminacio</div>}
            {(session.killFeed||[]).map((e,i)=>(
              <div key={i} style={{background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:"12px 14px",marginBottom:8}}>
                {e.noKiller?<div><span style={{color:C.red,fontWeight:700}}>{e.victim}</span><span style={{color:C.muted}}> — sense killer</span></div>:<div><div style={{fontSize:14,marginBottom:4}}><span style={{color:C.red,fontWeight:700}}>{e.victim}</span><span style={{color:C.muted2}}> ← </span><span style={{color:C.green,fontWeight:700}}>{e.killer}</span></div>{e.bounty!=null&&<Badge color={fc} label={`${e.bounty}€`}/>}</div>}
              </div>
            ))}
          </div>
        )}

        {rtab==="blinds" && (
          <div>
            <div style={{background:C.bg2,border:`1px solid ${C.goldD}`,borderRadius:16,padding:16,textAlign:"center",marginBottom:14}}>
              <div style={{fontSize:9,color:C.gold,letterSpacing:2,marginBottom:4}}>{bl.brk?"DESCANS":"NIV."+bl.level}  -  {bl.time}  -  {bl.mins}min</div>
              <div style={{fontSize:30,fontWeight:900,color:bl.brk?C.green:C.gold}}>{bl.brk?"☕ DESCANS":bl.sb+"/"+bl.bb}</div>
              {!bl.brk&&bl.ante>0&&<div style={{fontSize:11,color:C.muted2}}>Ante {bl.ante}</div>}
              {nextBl&&<div style={{color:C.muted2,fontSize:11,marginTop:6}}>Proper: {nextBl.brk?"DESCANS de "+nextBl.mins+" min":nextBl.sb+"/"+nextBl.bb} ({nextBl.time})</div>}
              {isAdmin&&<div style={{display:"flex",gap:8,justifyContent:"center",marginTop:14}}><Btn small outline onClick={()=>upSess(s=>({...s,curLvl:Math.max(0,s.curLvl-1)}))}>◀</Btn><Btn small gold onClick={()=>upSess(s=>({...s,curLvl:Math.min(s.curLvl+1,s.blinds.length-1)}))}>Seg ▶</Btn></div>}
            </div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
              <Label>Tots els nivells ({session.blinds.length})</Label>
              {isAdmin&&<Btn small outline onClick={()=>setBlEdit(x=>!x)}>{blEdit?"✓ Fet":"✏️ Editar"}</Btn>}
            </div>
            <BlindsEditor levels={session.blinds} startH={session.startH!=null?session.startH:(parseInt((session.blinds[0]||{}).time,10)||16)} edit={isAdmin&&blEdit} color={C.gold} curLvl={session.curLvl} minDel={session.curLvl+1} onChange={list=>upSess(s=>({...s,blinds:list}))} />
          </div>
        )}

        {rtab==="timer" && (
          <div style={{textAlign:"center"}}>
            <div style={{position:"relative",width:220,height:220,margin:"0 auto 24px"}}>
              <svg width="220" height="220" style={{transform:"rotate(-90deg)"}}>
                <circle cx="110" cy="110" r="96" fill="none" stroke={C.bg3} strokeWidth="12"/>
                <circle cx="110" cy="110" r="96" fill="none" stroke={timerRed?C.red:C.gold} strokeWidth="12"
                  strokeDasharray={String(2*Math.PI*96)} strokeDashoffset={String(2*Math.PI*96*(1-pct/100))}
                  strokeLinecap="round" style={{transition:"stroke-dashoffset .9s linear"}}/>
              </svg>
              <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
                <div style={{fontSize:48,fontWeight:900,color:timerRed?C.red:C.text}}>{fmt_t(session.timeLeft)}</div>
                <div style={{fontSize:11,color:C.muted}}>{bl.brk?"Descans":"Niv."+bl.level}  -  {bl.time}</div>
              </div>
            </div>
            {isAdmin&&<div style={{display:"flex",gap:10,justifyContent:"center",marginBottom:16}}>
              <button onClick={()=>upSess(s=>({...s,running:!s.running,ts:Date.now()}))} style={{background:session.running?C.red:C.gold,color:session.running?C.text:C.bg,border:"none",borderRadius:12,padding:"15px 32px",fontWeight:800,cursor:"pointer",fontSize:20,fontFamily:"inherit"}}>{session.running?"⏸":"▶"}</button>
              <button onClick={()=>upSess(s=>({...s,timeLeft:s.blinds[s.curLvl].mins*60,running:false}))} style={{background:C.bg2,color:C.muted2,border:`1px solid ${C.border}`,borderRadius:12,padding:"15px 18px",cursor:"pointer",fontSize:20,fontFamily:"inherit"}}>↺</button>
            </div>}
            {isAdmin&&<div style={{display:"flex",gap:8,justifyContent:"center"}}><Btn small outline onClick={()=>upSess(s=>({...s,curLvl:Math.max(0,s.curLvl-1)}))}>◀</Btn><Btn small gold onClick={()=>upSess(s=>({...s,curLvl:Math.min(s.curLvl+1,s.blinds.length-1),timeLeft:s.blinds[Math.min(s.curLvl+1,s.blinds.length-1)].mins*60}))}>Seg ▶</Btn></div>}
          </div>
        )}

        </div>
        </div>

        {/* Modals */}
        {confirModal!=null&&<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.88)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:110,padding:20}}><div style={{...S.card,border:`1px solid ${C.red}`,maxWidth:340,width:"100%",borderRadius:20,padding:28,textAlign:"center"}}><div style={{fontSize:42,marginBottom:8}}>⚠️</div><div style={{fontWeight:800,fontSize:17,marginBottom:8}}>Eliminar {session.players[confirModal.vi]?session.players[confirModal.vi].emoji+" "+session.players[confirModal.vi].name:""}?</div><div style={{color:C.muted2,fontSize:13,marginBottom:24}}>{session.rebuyOpen?"Pot fer recompra fins al freeze.":"Eliminacio permanent."}</div><div style={{display:"flex",gap:10}}><Btn full onClick={()=>setConf(null)}>Cancel - lar</Btn><Btn full danger onClick={()=>{ if(session.evSlot) { doElim(confirModal.vi, null, null); } else { setElimModal({vi:confirModal.vi}); setConf(null); } }}>Confirmar</Btn></div></div></div>}
        {elimModal!=null&&<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.92)",display:"flex",alignItems:"flex-end",justifyContent:"center",zIndex:100,padding:16}}><div style={{background:C.bg1,border:`1px solid ${fc}`,borderRadius:20,padding:24,width:"100%",maxWidth:480}}><div style={{fontWeight:800,fontSize:17,marginBottom:4,color:fc}}>{fmt.emoji} Eliminacio</div><div style={{fontSize:14,marginBottom:10}}><span style={{color:C.red,fontWeight:700}}>{session.players[elimModal.vi]?session.players[elimModal.vi].emoji+" "+session.players[elimModal.vi].name:""}</span><span style={{color:C.muted2}}> — qui l'ha matat?</span></div><div style={{display:"flex",flexDirection:"column",gap:7,maxHeight:280,overflowY:"auto"}}>{session.players.map((p,i)=>{if(!p.active||i===elimModal.vi)return null;return(<button key={i} onClick={()=>{if(fmt.id==="mystery"&&!session.rebuyOpen){setEnvModal({ki:i,vi:elimModal.vi});setElimModal(null);}else doElim(elimModal.vi,i,undefined);}} style={{display:"flex",alignItems:"center",gap:12,background:C.bg2,border:`1px solid ${C.border}`,color:C.text,borderRadius:12,padding:"12px 14px",fontWeight:700,cursor:"pointer",fontSize:14,textAlign:"left",fontFamily:"inherit"}}><span style={{fontSize:22}}>{p.emoji}</span><span style={{flex:1}}>{p.name}</span>{fmt.bounty&&<Badge label={`🎯${f2(p.bounty||0)}€`} color={fc}/>}</button>);})}</div><div style={{display:"flex",gap:8,marginTop:12}}><button onClick={()=>doElim(elimModal.vi,null,undefined)} style={{flex:1,background:C.bg2,color:C.muted2,border:`1px solid ${C.border}`,borderRadius:10,padding:"10px 0",cursor:"pointer",fontWeight:600,fontSize:13,fontFamily:"inherit"}}>Sense killer</button><button onClick={()=>setElimModal(null)} style={{background:"none",border:"none",color:C.muted,cursor:"pointer",fontSize:13,padding:"10px 14px",fontFamily:"inherit"}}>Cancel</button></div></div></div>}
        {envModal!=null&&<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.96)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:200,padding:20}}><div style={{background:"#1a0a2e",border:`2px solid ${C.purple}`,borderRadius:20,padding:28,maxWidth:420,width:"100%"}}><EnvPicker envelopes={mystPool.length>0?mystPool:[1,2,3]} killer={session.players[envModal.ki]?session.players[envModal.ki].emoji+" "+session.players[envModal.ki].name:""} victim={session.players[envModal.vi]?session.players[envModal.vi].emoji+" "+session.players[envModal.vi].name:""} onPick={onEnvPick}/><button onClick={()=>setEnvModal(null)} style={{marginTop:16,width:"100%",background:"none",border:"none",color:C.muted,cursor:"pointer",fontSize:12,fontFamily:"inherit"}}>Cancel - lar</button></div></div>}

        <BottomNav screen="session" go={go} hasSession={true} />
      </Page>
    );
  }

  // --------------------------------------------------------------------------
  // HISTORY
  // --------------------------------------------------------------------------
  if(screen === "history") {
    const rank = getRank(rankSeason);

    // ── Detail / Edit view ─────────────────────────────────────────────────
    if(hDetail != null) {
      const s = history.find(t=>t.id===hDetail);
      if(!s){setHDetail(null); return null;}
      const fColor = (getFmt(s.fmtId)||{}).color || C.gold;
      const isEditing = hEdit === hDetail;

      // Save edits back to history
      const saveEdit = (field, value) => {
        const h = history.map(t => t.id===hDetail ? {...t, [field]:value} : t);
        setHistory(h); save(pool, h, session||undefined);
      };
      const saveWinner = (idx, field, value) => {
        const winners = (s.winners||[]).map((w,i) => i===idx ? {...w,[field]:value} : w);
        saveEdit('winners', winners);
      };
      const saveSummary = (idx, field, value) => {
        const summary = (s.summary||[]).map((p,i) => i===idx ? {...p,[field]:parseFloat(value)||0} : p);
        // Recalc transfers from updated nets
        const nets = summary.map(p=>({n:p.name,v:p.net}));
        const D = nets.filter(x=>x.v<-.01).map(x=>({...x})).sort((a,b)=>a.v-b.v);
        const R = nets.filter(x=>x.v>.01).map(x=>({...x})).sort((a,b)=>b.v-a.v);
        const transfers=[]; let di=0,ri=0;
        const dc=D.map(x=>({...x})), rc=R.map(x=>({...x}));
        while(di<dc.length&&ri<rc.length){
          const a=f2(Math.min(-dc[di].v,rc[ri].v));
          if(a>.01) transfers.push({from:dc[di].n,to:rc[ri].n,amount:a});
          dc[di].v=f2(dc[di].v+a); rc[ri].v=f2(rc[ri].v-a);
          if(Math.abs(dc[di].v)<.01)di++; if(Math.abs(rc[ri].v)<.01)ri++;
        }
        const h = history.map(t => t.id===hDetail ? {...t,summary,transfers} : t);
        setHistory(h); save(pool,h,session||undefined);
      };

      return (
        <Page>
          <div style={{padding:"22px 0 14px",display:"flex",alignItems:"center",gap:12}}>
            <button onClick={()=>{setHDetail(null);setHEdit(null);}} style={{background:"none",border:"none",color:C.muted2,fontSize:22,cursor:"pointer",fontFamily:"inherit"}}>←</button>
            <div style={{flex:1}}>
              {isEditing
                ? <input value={s.name} onChange={e=>saveEdit('name',e.target.value)}
                    style={{...S.input,fontSize:16,fontWeight:800,padding:"6px 10px"}}/>
                : <div style={{fontSize:17,fontWeight:800}}>{s.name}</div>
              }
              <div style={{fontSize:11,color:C.muted2,marginTop:2}}>{s.date} - {s.numPlayers} jugadors</div>
            </div>
            {isAdmin&&(
              <div style={{display:"flex",gap:6}}>
                <button onClick={()=>setHEdit(isEditing?null:hDetail)} style={{background:isEditing?C.green+"22":C.bg2,color:isEditing?C.green:C.muted2,border:`1px solid ${isEditing?C.green:C.border}`,borderRadius:8,padding:"6px 10px",cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700}}>
                  {isEditing?"✓ Fet":"✏️ Edit"}
                </button>
                <button onClick={()=>{
                  const h=history.filter(t=>t.id!==hDetail);
                  setHistory(h); save(pool,h,session||undefined); setHDetail(null); setHEdit(null);
                }} style={{background:C.red+"22",color:C.red,border:`1px solid ${C.red}44`,borderRadius:8,padding:"6px 10px",cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700}}>
                  🗑 Eliminar
                </button>
              </div>
            )}
          </div>

          <Card gold>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
              <Badge label={s.fmtEmoji+" "+s.fmtLabel} color={fColor}/>
              <div style={{textAlign:"right"}}>
                {isEditing
                  ? <input type="number" value={s.pot} onChange={e=>saveEdit('pot',parseFloat(e.target.value)||0)}
                      style={{...S.input,width:90,padding:"4px 8px",fontSize:16,fontWeight:800,color:C.gold,textAlign:"right"}}/>
                  : <div style={{color:C.gold,fontWeight:800,fontSize:18}}>{s.pot}€</div>
                }
              </div>
            </div>
            <Label>Classificacio</Label>
            {(s.winners||[]).map((w,i)=>(
              <div key={i} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 0",borderBottom:i<(s.winners||[]).length-1?`1px solid ${C.border}`:"none"}}>
                <span style={{fontSize:20}}>{"🥇🥈🥉"[i]||`${i+1}e`}</span>
                {isEditing
                  ? <input value={w.name} onChange={e=>saveWinner(i,'name',e.target.value)} style={{...S.input,flex:1,padding:"4px 8px",fontSize:13}}/>
                  : <span style={{flex:1,fontWeight:700}}>{w.name}</span>
                }
                {isEditing
                  ? <input type="number" value={w.prize} onChange={e=>saveWinner(i,'prize',parseFloat(e.target.value)||0)} style={{...S.input,width:80,padding:"4px 8px",fontSize:13,textAlign:"right"}}/>
                  : <strong style={{color:MCOL[i]||C.muted}}>{w.ticket?"tiquet":w.prize+"€"}</strong>
                }
                {isEditing&&(s.winners||[]).length>1&&<button onClick={()=>saveEdit('winners',(s.winners||[]).filter((_,j)=>j!==i))} style={{background:"none",border:"none",color:C.red,cursor:"pointer",fontSize:16,padding:0}}>✕</button>}
              </div>
            ))}
            {isEditing&&<button onClick={()=>saveEdit('winners',[...(s.winners||[]),{name:"",prize:0}])} style={{marginTop:8,background:"none",border:`1px dashed ${C.border}`,color:C.muted,borderRadius:8,padding:"6px 14px",cursor:"pointer",fontSize:12,fontFamily:"inherit",width:"100%"}}>+ Afegir guanyador</button>}
          </Card>

          {(s.payouts||[]).length>0&&<PayoutsCard rec={s} onToggle={togglePaid} canEdit={isAdmin} />}
          {(s.entries||(s.damages||0)>0||s.host)&&(
            <div style={{fontSize:11,color:C.muted2,margin:"0 4px 12px",lineHeight:1.6}}>
              {s.entries?s.entries+" entrades  -  "+(s.np||(s.winners||[]).length)+" places premiades":""}
              {(s.damages||0)>0?<div style={{color:C.gold}}>Desperfectes descomptats del pot: {s.damages}€</div>:null}
              {s.host?<div>Amfitrio: {s.host}</div>:null}
              {(s.foodTotal||0)>0?<div>Menjar/beguda: {s.foodTotal}€ pagats per {s.foodPayer||"?"}</div>:null}
            </div>
          )}
          {(s.summary||[]).length>0&&(
            <Card>
              <Label>Si pagueu per transferencia (Bizum)</Label>
              {s.summary.map((p,i)=>(
                <div key={i} style={{display:"flex",alignItems:"center",gap:8,marginBottom:7,background:C.bg2,borderRadius:10,padding:"9px 12px"}}>
                  <span style={{fontSize:18}}>{p.emoji||"🃏"}</span>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:700,fontSize:13}}>{p.name}</div>
                    {isEditing
                      ? <div style={{display:"flex",gap:6,marginTop:4}}>
                          <input type="number" value={p.spent} onChange={e=>saveSummary(i,'spent',e.target.value)} style={{...S.input,width:70,padding:"3px 6px",fontSize:11}} placeholder="Gastat"/>
                          <span style={{color:C.muted,alignSelf:"center",fontSize:10}}>€ gastat</span>
                        </div>
                      : <div style={{fontSize:11,color:C.muted2}}>{p.spent}€ gastats{p.food?"  -  menjar "+(p.food>0?"+":"")+p.food+"€":""}</div>
                    }
                  </div>
                  {isEditing
                    ? <div style={{display:"flex",alignItems:"center",gap:4}}>
                        <input type="number" value={p.net} onChange={e=>saveSummary(i,'net',e.target.value)} style={{...S.input,width:70,padding:"3px 6px",fontSize:13,textAlign:"right",color:p.net>=0?C.green:C.red}}/>
                        <span style={{fontSize:11,color:C.muted}}>€</span>
                      </div>
                    : <div style={{fontWeight:800,color:p.net>=0?C.green:C.red,fontSize:14}}>{p.net>=0?"+":""}{p.net}€</div>
                  }
                </div>
              ))}
              {(s.transfers||[]).length>0&&(
                <>
                  <Divider/>
                  <div style={{fontSize:10,color:C.muted2,marginBottom:8,fontWeight:700}}>TRANSFERENCIES</div>
                  {s.transfers.map((t,i)=>(
                    <div key={i} style={{display:"flex",alignItems:"center",gap:8,marginBottom:8,background:C.bg2,borderRadius:10,padding:"10px 13px"}}>
                      <div style={{flex:1}}>
                        <span style={{color:C.red,fontWeight:700}}>{t.from}</span>
                        <span style={{color:C.muted2}}> paga </span>
                        <span style={{color:C.green,fontWeight:700}}>{t.to}</span>
                      </div>
                      <strong style={{color:C.gold,fontSize:16}}>{t.amount}€</strong>
                    </div>
                  ))}
                </>
              )}
            </Card>
          )}

          {isEditing&&(
            <div style={{background:C.bg1,border:`1px solid ${C.border}`,borderRadius:12,padding:12,marginBottom:10}}>
              <Label>Data</Label>
              <input type="date" value={s.date||""} onChange={e=>saveEdit('date',e.target.value)} style={{...S.input}}/>
            </div>
          )}

          <BottomNav screen="history" go={go} hasSession={!!session} />
        </Page>
      );
    }

    return (
      <Page>
        <div style={{padding:"24px 0 14px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div style={{fontSize:19,fontWeight:800}}>📊 Stats i Historial</div>
          {isAdmin&&history.length>0&&<button onClick={()=>{const h=[];setHistory(h);save(pool,h,null);}} style={{background:C.red+"22",color:C.red,border:`1px solid ${C.red}44`,borderRadius:8,padding:"6px 12px",cursor:"pointer",fontSize:11,fontFamily:"inherit",fontWeight:700}}>🗑 Esborrar tot</button>}
        </div>
        {history.length===0&&<div style={{textAlign:"center",padding:"60px 0"}}><div style={{fontSize:64,marginBottom:12}}>🃏</div><div style={{fontWeight:700,fontSize:16,marginBottom:6}}>Encara no hi ha torneigs</div><Btn gold onClick={()=>go("new")}>+ Nou Torneig</Btn></div>}
        {rank.length>0&&(
          <Card style={{marginBottom:10}}>
            <Label>🏆 Ranking</Label>
            <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:10}}>
              {["all"].concat(Array.from(new Set(history.map(h=>(seasonOf(h.date)||{}).label).filter(Boolean)))).map(lb=>(
                <button key={lb} onClick={()=>setRankSeason(lb)} style={{padding:"5px 10px",borderRadius:8,cursor:"pointer",fontFamily:"inherit",fontSize:11,fontWeight:700,background:rankSeason===lb?C.gold:C.bg2,color:rankSeason===lb?C.bg:C.muted2,border:`1px solid ${rankSeason===lb?C.gold:C.border}`}}>{lb==="all"?"Total":lb}</button>
              ))}
            </div>
            {rank.map((r,i)=>(
              <div key={r.name} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 0",borderBottom:i<rank.length-1?`1px solid ${C.border}`:"none"}}>
                <span style={{fontSize:20,width:28}}>{"🥇🥈🥉"[i]||`${i+1}.`}</span>
                <span style={{flex:1,fontWeight:700,fontSize:14}}>{r.name}</span>
                <div style={{textAlign:"right"}}>
                  <div style={{fontWeight:700,color:C.gold,fontSize:15}}>{r.earned}€</div>
                  <div style={{fontSize:10,color:C.muted2}}>{r.wins} vic - {r.sessions}</div>
                </div>
              </div>
            ))}
          </Card>
        )}
        {history.map((s,i)=>{
          const fColor=(getFmt(s.fmtId)||{}).color||C.gold;
          return(
            <div key={s.id||i} style={{background:C.bg1,border:`1px solid ${C.border}`,borderRadius:16,marginBottom:12,overflow:"hidden"}}>
              <div onClick={()=>setHDetail(s.id||i)} style={{background:fColor+"18",borderBottom:`1px solid ${fColor}33`,padding:"12px 16px",display:"flex",alignItems:"center",justifyContent:"space-between",cursor:"pointer"}}>
                <div><div style={{fontWeight:800,fontSize:15}}>{s.name}</div><div style={{fontSize:11,color:C.muted2}}>{s.date} - {s.fmtEmoji} {s.fmtLabel}{seasonOf(s.date)?" - "+seasonOf(s.date).short:""}</div></div>
                <div style={{fontWeight:900,color:C.gold,fontSize:20}}>{s.pot}€</div>
              </div>
              <div style={{padding:"12px 16px"}}>
                {(s.winners||[])[0]&&<div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10,background:C.gold+"11",borderRadius:10,padding:"8px 12px"}}><span style={{fontSize:22}}>🥇</span><span style={{flex:1,fontWeight:800,fontSize:14,color:C.gold}}>{s.winners[0].name}</span><strong style={{color:C.gold}}>{s.winners[0].prize}€</strong></div>}
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,textAlign:"center",flex:1}}>
                    {[{l:"Jugadors",v:s.numPlayers},{l:"Buy-in",v:s.buyIn+"€"},{l:"Premis",v:(s.winners||[]).length+"🏆"}].map(({l,v})=><div key={l} style={{background:C.bg2,borderRadius:8,padding:"6px 4px"}}><div style={{fontWeight:700,fontSize:13}}>{v}</div><div style={{fontSize:9,color:C.muted}}>{l}</div></div>)}
                  </div>
                  {isAdmin&&<button onClick={e=>{e.stopPropagation();const h=history.filter(t=>t.id!==s.id);setHistory(h);save(pool,h,session||undefined);}} style={{background:C.red+"22",color:C.red,border:`1px solid ${C.red}44`,borderRadius:8,padding:"8px 10px",cursor:"pointer",fontSize:14,flexShrink:0,fontFamily:"inherit"}}>🗑</button>}
                </div>
              </div>
            </div>
          );
        })}
        <BottomNav screen={screen} go={go} hasSession={!!session} />
      </Page>
    );
  }

  // --------------------------------------------------------------------------
  // RULES (estatuts)
  // --------------------------------------------------------------------------
  if(screen === "rules") {
    const arts = [
      {t:"1. Drets de l'amfitrio", x:"Qui cedeix el seu domicili per a una partida o torneig oficial es l'amfitrio i queda exempt del repartiment de les despeses de menjar i beguda de la sessio."},
      {t:"2. Desperfectes", x:"Els danys fortuits a l'espai de joc es cobreixen amb el pot de la partida i nomes es reparteix l'import restant entre els premiats (ITM). Si el cost supera el pot, s'hi destina tot el pot i la Junta decideix com liquidar la diferencia. Si hi ha negligencia, mal us o accio intencionada, el responsable paga el cost integre."},
      {t:"3. Socis, participacio i vot", x:"Es pot ser soci sense limit d'edat, pero per jugar cal tenir 16 anys. Per votar cal ser major d'edat (18) i haver participat en 3 tornejos oficials."},
      {t:"4. Temporades i Main Events", x:"Any 1 = 2025. Cada any te dues temporades: T1 (gener-juny) i T2 (juliol-desembre). Cada temporada acaba amb un Main Event (estiu i Nadal/Cap d'Any) amb normes propies que defineix la Junta; per aixo no formen part d'aquesta app."},
      {t:"6.1 Errors al repartiment inicial", x:"Si es gira la 1a o 2a carta i algu la veu, es recullen les cartes, es barreja i es repeteix. A partir de la 3a carta, la descoberta queda al centre com a cremada i el jugador rep la seguent, llevat que decideixi quedar-se la descoberta."},
      {t:"6.2 Errors al board", x:"Flop amb menys de 3 cartes: es completa amb la seguent. Si es descobreix la crema o es giren cartes de mes, es barregen el flop i la crema amb la baralla i es torna a tirar el flop. Turn i river igual: es mantenen les cartes ja validades i es repeteix nomes el carrer."},
      {t:"6.3 Ocultar cartes", x:"Qui guanya una ma sense showdown pot no ensenyar les cartes. Mirar-ne les d'un altre sense permis comporta la sancio del Comite d'Arbitratge i Disciplina."},
      {t:"6.4 Showdown", x:"Al showdown cal ensenyar obligatoriament les dues cartes per reclamar el pot."},
      {t:"6.5 All-in", x:"Davant d'un all-in, l'ultim a actuar no pot ensenyar cartes abans de decidir. Si les ensenya abans d'anunciar el call, s'enten que fa fold."},
    ];
    const rows = [["1 a 7 entrades",1],["8 a 14 entrades",2],["15 a 22 entrades",3],["23 a 30 entrades",4],["31 a 39 entrades",5],["40 a 49 entrades",6],["50 a 59 entrades",7],["60 a 69 entrades",8],["70 a 79 entrades",9],["80 a 89 entrades",10],["90 a 99 entrades",11],["100 o mes entrades",12]];
    return (
      <Page>
        <div style={{padding:"22px 0 14px",display:"flex",alignItems:"center",gap:12}}>
          <button onClick={()=>go("home")} style={{background:"none",border:"none",color:C.muted2,fontSize:22,cursor:"pointer",fontFamily:"inherit"}}>←</button>
          <div style={{flex:1}}><div style={{fontSize:17,fontWeight:800}}>📜 Estatuts FPAP</div><div style={{fontSize:11,color:C.muted2}}>Actualitzat novembre 2026 - {seasonOf(new Date().toISOString().slice(0,10)).label}</div></div>
        </div>
        <Card gold>
          <Label>5. Estructura de premis (ITM)</Label>
          <div style={{fontSize:11,color:C.muted2,marginBottom:10}}>Les places premiades es fixen en tancar les recompres, segons el total d'entrades (buy-ins + recompres).</div>
          {rows.map(([lb,n])=>(
            <div key={n} style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:"2px 8px",padding:"6px 0",borderBottom:`1px solid ${C.border}`,fontSize:12}}>
              <span style={{width:118,color:C.muted2}}>{lb}</span>
              <span style={{width:64,fontWeight:700}}>{n} {n===1?"premi":"premis"}</span>
              <span style={{flex:1,minWidth:200,color:C.gold,fontWeight:700,textAlign:"right",fontSize:11}}>{SPLITS[n].map(x=>Math.round(x*100)+"%").join(" / ")}</span>
            </div>
          ))}
          <div style={{fontSize:11,color:C.muted2,marginTop:10}}>Si el calcul genera centims, els imports s'arrodoneixen a l'euro i la diferencia s'ajusta al premi del primer classificat. Aixo val tambe per al Main Event.</div>          ))}
        </Card>
        {arts.map(a=>(
          <Card key={a.t}>
            <div style={{fontWeight:800,fontSize:13,marginBottom:6}}>{a.t}</div>
            <div style={{fontSize:12,color:C.muted2,lineHeight:1.6}}>{a.x}</div>
          </Card>
        ))}
        <div style={{fontSize:11,color:C.muted,textAlign:"center",margin:"8px 0 16px",lineHeight:1.6}}>Qualsevol situacio no prevista la resol, amb caracter vinculant, el Comite d'Arbitratge i Disciplina de la FPAP.<br/>Aprovat a Avinyonet de Puigventos, 16 de novembre de 2026.</div>
        <BottomNav screen={screen} go={go} hasSession={!!session} />
      </Page>
    );
  }

  return null;
}
