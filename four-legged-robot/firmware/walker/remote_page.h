// The phone remote, served by the robot itself. Hold a button to move; letting go stops the robot.
#pragma once
const char REMOTE_PAGE[] PROGMEM = R"page(<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><title>Four-Legged Robot</title>
<style>
body{margin:0;padding:16px;background:#0a2f52;color:#bfe4ff;font:17px system-ui,sans-serif;text-align:center;-webkit-user-select:none;user-select:none}
h1{font-size:20px;margin:4px 0}#s{min-height:48px;margin:8px 0}
.g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;max-width:380px;margin:0 auto 14px}
button{font:inherit;font-weight:600;padding:22px 4px;border:1px solid #2a5580;border-radius:10px;background:#0d3a63;color:inherit;touch-action:none}
button:active,.on{background:#7dd3fc;color:#04202b}.r{background:#8c2f2f}
details{max-width:380px;margin:18px auto;text-align:left}summary{padding:10px 0;font-weight:600}form{display:flex;gap:8px}input{flex:1;min-width:0;font:16px monospace;padding:10px;border:1px solid #2a5580;border-radius:8px;background:#082444;color:inherit}form button{padding:10px 16px}pre{white-space:pre-wrap;font-size:13px;-webkit-user-select:text;user-select:text}
</style><h1>Four-Legged Robot</h1><div id="s" role="status">Connecting...</div>
<div class="g"><i></i><button data-d="1,0">Forward</button><i></i>
<button data-d="0,-1">Left</button><button data-c="stop">Stop</button><button data-d="0,1">Right</button>
<i></i><button data-d="-1,0">Back</button><i></i></div>
<div class="g"><button data-c="stand">Stand up</button><button data-c="dance">Dance</button><button class="r" data-c="limp">Limp</button></div>
<p>Hold a direction to move. "Limp" turns every servo off, so the robot drops.</p>
<details><summary>Setup</summary><form><input id="q" aria-label="Command" placeholder="help" autocapitalize="off" autocomplete="off" spellcheck="false"><button>Send</button></form><pre id="o"></pre></details>
<script>
let held=null,busy=false;const s=document.getElementById("s");
async function post(u){try{const r=await fetch(u,{method:"POST",signal:AbortSignal.timeout(800)});s.textContent=await r.text()}catch(e){s.textContent="No connection to the robot"}}
async function tick(){if(busy)return;busy=true;await post(held?"/drive?d="+held:"/status");busy=false}
setInterval(()=>{if(held)tick()},200);setInterval(()=>{if(!held)tick()},1000);
function release(){if(held){held=null;post("/do?c=stop")}document.querySelectorAll(".on").forEach(b=>b.classList.remove("on"))}
document.querySelectorAll("[data-d]").forEach(b=>{b.onpointerdown=e=>{e.preventDefault();held=b.dataset.d;b.classList.add("on");tick()}});
["pointerup","pointercancel","blur"].forEach(n=>addEventListener(n,release));
document.addEventListener("visibilitychange",()=>{if(document.hidden)release()});
document.addEventListener("contextmenu",e=>e.preventDefault());
document.querySelectorAll("[data-c]").forEach(b=>b.onclick=()=>post("/do?c="+b.dataset.c));
document.querySelector("form").onsubmit=async e=>{e.preventDefault();const q=document.getElementById("q"),o=document.getElementById("o");
try{const r=await fetch("/setup?q="+encodeURIComponent(q.value||"help"),{method:"POST",signal:AbortSignal.timeout(2000)});o.textContent=(await r.text())||"OK";q.select()}catch(x){o.textContent="No connection to the robot"}};
</script></html>)page";
