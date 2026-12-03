const paperEl=id=>document.getElementById(id);
const money=value=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}).format(Number(value)||0);
function paperCard(title,detail,meta){
 const card=document.createElement("article");card.className="history-card";
 const head=document.createElement("div");head.className="history-card-head";
 const name=document.createElement("b");name.textContent=title;
 const value=document.createElement("strong");value.textContent=detail;
 head.append(name,value);card.append(head);
 if(meta){const p=document.createElement("p");p.textContent=meta;card.append(p);}
 return card;
}
async function refreshPaper(){
 try{
  const response=await fetch("/api/paper/state");const d=await response.json();if(!response.ok)throw new Error(d.error||"Paper state unavailable");
  paperEl("paperMode").textContent=d.enabled?"RUNNING · PAPER ONLY":"STOPPED";
  paperEl("paperMode").className="tag";
  paperEl("paperBalance").textContent=money(d.balance);
  paperEl("paperEquity").textContent=money(d.equity);
  paperEl("paperOpenPnl").textContent=money(d.openPnl);
  paperEl("paperOpenCount").textContent=d.openPositions.length+" / "+d.maxOpenPositions;
  paperEl("paperClosedCount").textContent=d.closedCount;
  paperEl("paperStart").disabled=d.enabled;
  paperEl("paperStop").disabled=!d.enabled;
  paperEl("paperMessage").textContent=d.enabled
   ?"Automatic paper trading is active. New positions are considered when the market scanner returns BUY or SELL. Broker connection: none; real execution: disabled."
   :"Stopped. Existing simulated positions remain monitored, but no new positions will be opened.";
  const open=paperEl("paperPositions");open.replaceChildren();
  if(!d.openPositions.length){const empty=document.createElement("div");empty.className="history-empty";empty.textContent="No open paper positions.";open.append(empty);}
  d.openPositions.forEach(p=>{
   const pnl=money(p.unrealised);
   const meta="Entry "+Number(p.entryPrice).toPrecision(8)+" · Mark "+Number(p.markPrice).toPrecision(8)+" · Stop "+Number(p.stopPrice).toPrecision(8)+" · Target "+Number(p.targetPrice).toPrecision(8)+" · Size "+Number(p.quantity).toPrecision(6)+" · Risk budget "+money(p.riskBudget);
   open.append(paperCard(p.symbol+" · "+p.side,pnl,meta));
  });
  const closed=paperEl("paperClosed");closed.replaceChildren();
  if(!d.recentClosedTrades.length){const empty=document.createElement("div");empty.className="history-empty";empty.textContent="No closed paper trades yet.";closed.append(empty);}
  d.recentClosedTrades.forEach(p=>{
   const meta="Entry "+Number(p.entryPrice).toPrecision(8)+" · Exit "+Number(p.exitPrice).toPrecision(8)+" · "+p.exitReason+" · Fees "+money(p.fees)+" · "+new Date(p.exitAt).toLocaleString();
   closed.append(paperCard(p.symbol+" · "+p.side,money(p.netPnl),meta));
  });
 }catch(error){paperEl("paperMessage").textContent="Could not load paper trading state: "+error.message;}
}
paperEl("paperStart").addEventListener("click",async()=>{
 paperEl("paperStart").disabled=true;paperEl("paperMessage").textContent="Starting the simulator and requesting a market scan…";
 try{
  const r=await fetch("/api/paper/start",{method:"POST"});if(!r.ok)throw new Error("Could not start paper simulator.");
  await fetch("/api/scan");await refreshPaper();
 }catch(e){paperEl("paperMessage").textContent="Simulator start request failed: "+e.message;await refreshPaper();}
});
paperEl("paperStop").addEventListener("click",async()=>{
 paperEl("paperStop").disabled=true;
 try{await fetch("/api/paper/stop",{method:"POST"});await refreshPaper();}
 catch(e){paperEl("paperMessage").textContent="Stop request failed: "+e.message;}
});
paperEl("paperRefresh").addEventListener("click",refreshPaper);
refreshPaper();setInterval(refreshPaper,60000);
