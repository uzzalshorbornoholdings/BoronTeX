/* ==========================================================================
   BORONTEX APP GUIDE - read this first. 2 minutes, plain language.
   This ONE file holds all BoronTeX logic and runs only in the browser.
   SECTION MAP - search these titles to jump to any part:
     HELPERS - dollar shortcuts for finding page elements
     SAVED SETTINGS - localStorage keys, APP STATE - editor and theme memory
     THEME - system preference, saved choice, recoloring
     STARTER DOCUMENT, EDITOR ACCESS, SAVING, FEEDBACK, ONLINE + PRIVACY
     LINTER, LOGS TAB, SESSION LOG, SAFETY, PREAMBLE SPLIT
     COMPILE, FALLBACK RENDERER, STATUS + AUTOSAVE
     EXPORT, TEMPLATES, CLICKABLE CONTENT
     AUTOCOMPLETE, SPELLCHECK, MASKING, DICTIONARY LOAD, SPELL PASS, MY WORDS
     AI CHAT, CHAT BUBBLES, BOT MARKDOWN, ASK AI
     SIDE PANELS, MATH DETECT, EDITOR STARTUP, ALL WIRING, STARTUP ORDER
     FIGURE CACHE, TIKZ ENGINE, MEDIA STUDIO STATE, FIGURE INSERT
     CLICK TO SOURCE, DOWNLOADS, FIGURE GALLERY, AI IMAGE
     FILE HELPERS, IMAGE FIT, DEVICE UPLOAD
     DIAGRAM RENDER, AI DIAGRAM, DIAGRAM OUTPUT, AI TIKZ, MEDIA WIRING
     RESIZABLE PANES, NARROW SCREENS, PUBLIC API, COLLAPSIBLE CARDS
   HOW TO MODIFY SAFELY: change text and labels freely. Keep the function
   names used by index.html buttons exactly in sync. After edits, reload,
   watch the browser console for errors, and test a clean doc, an equation,
   and one template before calling it done.
   ========================================================================== */
/* BoronTeX by Dining Philosophers — offline-first LaTeX editor: live preview (latex.js + KaTeX), client-side PDF (html2pdf/print), AI assistant */
(function(){
"use strict";
// HELPERS: $ and $$ are shortcuts for document.querySelector.
//   $("#pdfBtn") finds one element by id. $$(".tab") finds all tabs as an array.
//   HOW TO MODIFY: to wire a new button, give it an id in index.html, then $("#yourId").onclick = ... in bindUI().
const $ = (s, r)=> (r||document).querySelector(s);
const $$ = (s, r)=> Array.from((r||document).querySelectorAll(s));
// SAVED SETTINGS: keys used in browser localStorage. They keep the old texforge.* names
// on purpose so documents saved before the BoronTeX rebrand still load.
// HOW TO MODIFY: to reset a stuck browser, change a key name and old data is ignored.
const LS_KEY = "texforge.doc.v1"; // storage keys keep the legacy name so existing autosaves survive the BoronTeX rebrand
const LS_META = "texforge.meta.v1";
const PRIV_KEY = "borontex.privacy";
const AI_CUSTOM_KEY = "borontex.ai.custom.v1"; // optional own OpenAI-compatible endpoint+key (this browser only, never uploaded)
let privacyMode = false; // privacy mode: violet theme + all AI/network features stopped

// APP STATE: editor holds the CodeMirror code editor (null = plain textarea fallback).
// autoCompile redraws the preview as you type. currentTheme is light or dark.
// lastCompileMs feeds the word counter. privacyMode kills every AI feature when ON.
let editor = null; // CodeMirror instance or null
let autoCompile = true;
let compileTimer = null;
let lastCompileMs = 0;
// THEME: systemTheme reads the operating system light or dark preference.
// initTheme returns the saved choice if the user picked one, else the system value.
// applyTheme below puts data-theme on the html tag so the CSS file recolors the app.
const THEME_KEY="texforge.theme";
function systemTheme(){ try{ return matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"; }catch(e){ return "dark"; } }
function initTheme(){ try{ const s=localStorage.getItem(THEME_KEY); if(s==="light"||s==="dark") return s; }catch(e){} return systemTheme(); }
let currentTheme = initTheme();
// THEME SWITCH: applyTheme(t) recolors the whole app, the editor, and the browser tab color.
// Pass save=false at startup so first paint does not rewrite the saved choice.
// HOW TO MODIFY: to add a theme, add a new data-theme block in styles.css, then call applyTheme here.
function applyTheme(t,save){
  currentTheme=t;
  try{ document.documentElement.setAttribute("data-theme",t); }catch(e){}
  try{
    let m=document.querySelector('meta[name="theme-color"]');
    if(!m){ m=document.createElement("meta"); m.name="theme-color"; document.head.appendChild(m); }
    m.content = privacyMode ? "#e8e0f6" : (t==="light" ? "#f3f6f7" : "#052128");
  }catch(e){}
  try{
    const b=$("#themeBtn");
    if(b){ b.textContent = t==="dark" ? "Light" : "Dark"; b.setAttribute("aria-label", t==="dark"?"Switch to light mode":"Switch to dark mode"); }
  }catch(e){}
  try{ if(editor) editor.setOption("theme", (privacyMode||t==="light")?"default":"material-darker"); }catch(e){}
  if(save!==false){ try{ localStorage.setItem(THEME_KEY,t); }catch(e){} }
}
let previewZoom = 100;
let aiHistory = []; // {role, text}
let isCompiling = false;

// ---------- raw telemetry capture (hidden diagnostics) ----------
// TELEMETRY: local-only troubleshooting buffers opened by 7 clicks on the topbar logo.
// Console lines, page errors, and per-compile history are stored in page memory only
// (never uploaded, never saved). collectTelemetry() merges them with the live document,
// lint issues, settings, and engine flags. HOW TO MODIFY: to track a new signal, push
// it here with a cap; to expose a new field, extend collectTelemetry() only.
const TELEMETRY={
  bootAt:new Date().toISOString(),
  console:[], // {t, level, text}
  errors:[], // {t, kind, message, stack, source}
  compiles:[] // {t, ms, issues, errs, codeLen}
};
const TELEMETRY_MAX={console:200,errors:100,compiles:50};
function telemetryPush(list,item,cap){
  try{ list.push(item); if(list.length>cap) list.splice(0,list.length-cap); }catch(e){}
}
function telemetryText(v,maxLen){
  try{
    let s;
    if(typeof v==="string") s=v;
    else { try{ s=JSON.stringify(v); }catch(e){ s=String(v); } }
    if(s==null) s=""+v;
    if(s.length>maxLen) s=s.slice(0,maxLen)+"…[truncated "+(s.length-maxLen)+" chars]";
    return s;
  }catch(e){ return "[unstringifiable]"; }
}
try{
  ["log","warn","error","info","debug"].forEach(function(lv){
    try{
      const orig=console[lv]?console[lv].bind(console):null;
      if(!orig) return;
      console[lv]=function(){
        try{
          const parts=Array.prototype.map.call(arguments,function(a){ return telemetryText(a,2000); });
          telemetryPush(TELEMETRY.console,{t:new Date().toISOString(),level:lv,text:parts.join(" ").slice(0,4000)},TELEMETRY_MAX.console);
        }catch(e){}
        return orig.apply(null,arguments);
      };
    }catch(e){}
  });
}catch(e){}
try{
  window.addEventListener("error",function(e){
    try{
      telemetryPush(TELEMETRY.errors,{t:new Date().toISOString(),kind:"error",message:String((e&&(e.message||""))||"").slice(0,2000),stack:String((e&&e.error&&e.error.stack)||"").slice(0,3000),source:String((e&&(e.filename||""))||"")+":"+(e&&(e.lineno||""))+":"+(e&&(e.colno||""))},TELEMETRY_MAX.errors);
    }catch(_){}
  },true);
}catch(e){}
try{
  window.addEventListener("unhandledrejection",function(e){
    try{
      const r=e&&e.reason;
      telemetryPush(TELEMETRY.errors,{t:new Date().toISOString(),kind:"unhandledrejection",message:telemetryText((r&&(r.message||r))||"",2000),stack:telemetryText((r&&r.stack)||"",3000)},TELEMETRY_MAX.errors);
    }catch(_){}
  },true);
}catch(e){}

// ---------- default doc ----------
// STARTER DOCUMENT: the LaTeX shown on first run or via New. Plain text joined by newlines.
// HOW TO MODIFY: edit the lines inside return [...] to change what new users see. Keep
// backslashes doubled in JS strings. This is also the fallback if saved data is corrupt.
function defaultDoc(){
  try{
    if (window.root && root.defaultDoc) return String(root.defaultDoc);
  }catch(e){}
  return [
  "\\documentclass[11pt,a4paper]{article}",
  "\\usepackage[utf8]{inputenc}",
  "\\usepackage{amsmath,amssymb,amsfonts}",
  "\\usepackage{graphicx}",
  "\\usepackage{hyperref}",
  "\\usepackage{geometry}",
  "\\geometry{margin=2.5cm}",
  "\\title{My First \\LaTeX\\ Document}",
  "\\author{Your Name}",
  "\\date{\\today}",
  "\\begin{document}",
  "\\maketitle",
  "\\begin{abstract}",
  "Edit the code on the left and watch it render instantly. Export to PDF any time \\textemdash\\ even offline.",
  "\\end{abstract}",
  "\\section{Introduction}",
  "Welcome to \\textbf{BoronTeX}. Write \\textit{LaTeX} on the left, see the result on the right.",
  "Here is inline math $E = mc^2$ and a display equation:",
  "$$ \\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2} $$",
  "\\section{Lists and tables}",
  "\\begin{itemize}",
  "  \\item First item",
  "  \\item Second item with \\texttt{code}",
  "\\end{itemize}",
  "\\begin{center}",
  "\\begin{tabular}{|c|c|c|}",
  "\\hline",
  "A & B & C \\\\",
  "\\hline",
  "1 & 2 & 3 \\\\",
  "4 & 5 & 6 \\\\",
  "\\hline",
  "\\end{tabular}",
  "\\end{center}",
  "\\section{Conclusion}",
  "Press \\textbf{Export PDF} to download. Ask the AI assistant to fix errors, generate tables, or explain commands.",
  "\\end{document}"
  ].join("\n");
}
// EDITOR ACCESS: getCode reads the document, setCode replaces it, insertAtCursor pastes at
// the cursor. All three work with CodeMirror AND the plain-textarea fallback, so features
// never care which editor is active. HOW TO MODIFY: always use these, never touch the textarea directly.
function getCode(){
  if (editor) return editor.getValue();
  return $("#texInput").value;
}
function setCode(v){
  if (editor) editor.setValue(v);
  else $("#texInput").value = v;
  onCodeChanged();
}
function insertAtCursor(text){
  if (editor){
    const doc = editor.getDoc();
    const cur = doc.getCursor();
    doc.replaceRange(text, cur);
    editor.focus();
  } else {
    const ta = $("#texInput");
    const s = ta.selectionStart||ta.value.length, e = ta.selectionEnd||s;
    ta.value = ta.value.slice(0,s)+text+ta.value.slice(e);
    ta.selectionStart = ta.selectionEnd = s+text.length;
    ta.focus();
    onCodeChanged();
  }
}

// ---------- persistence ----------
// SAVING: saveLocal writes the document plus file name to this browser only (offline safe).
// loadLocal reads it back, else opens an old shared hash link, else the starter document.
// HOW TO MODIFY: to change autosave timing, see onCodeChanged. To rename files, see texFileName.
function saveLocal(silent){
  try{
    localStorage.setItem(LS_KEY, getCode());
    localStorage.setItem(LS_META, JSON.stringify({name: $("#fileNameInput").value||"main.tex", t: Date.now()}));
    if(!silent) toast("Saved locally ✓ (offline-safe)");
    $("#saveStateEl").textContent = "Saved " + new Date().toLocaleTimeString();
  }catch(e){ if(!silent) toast("Save failed: "+e.message); }
}
function loadLocal(){
  let v = null;
  try{ v = localStorage.getItem(LS_KEY); }catch(e){}
  if (v && v.length > 10) return v;
  // hash share?
  try{
    const h = location.hash||"";
    if (h.startsWith("#tex=")){
      const b64 = decodeURIComponent(h.slice(5));
      // lz-string decompress if available else base64
      if (window.LZString && LZString.decompressFromEncodedURIComponent) {
        const d = LZString.decompressFromEncodedURIComponent(b64);
        if (d) return d;
      }
      try{ return decodeURIComponent(escape(atob(b64))); }catch(e2){}
    }
  }catch(e){}
  return defaultDoc();
}

// ---------- toast / status ----------
let toastT=null;
// FEEDBACK: toast shows the small black popup at the bottom. setCompileStatus colors the
// pill in the preview header (ok green, warn amber). HOW TO MODIFY: call toast after any
// user action so something always visibly happens. Keep messages short, no document text.
function toast(msg){
  const el=$("#toastEl"); el.textContent=msg; el.classList.add("show");
  clearTimeout(toastT); toastT=setTimeout(()=>el.classList.remove("show"),2200);
}
// CONFIRM MODAL: custom replacement for the native confirm() dialog. Native dialogs can be
// blocked by the browser (or the hosting page), which used to break New/Clear/template-switch.
// HOW TO MODIFY: await askConfirm("message") — resolves true on OK, false on Cancel/backdrop/Esc.
let confirmResolve=null;
function askConfirm(msg){
  return new Promise((res)=>{
    try{ $("#confirmMsg").textContent=msg; }catch(e){}
    try{ $("#confirmModal").hidden=false; }catch(e){}
    confirmResolve=res;
    setTimeout(()=>{ try{ $("#confirmOkBtn").focus(); }catch(e){} },30);
  });
}
function closeConfirm(v){
  try{ $("#confirmModal").hidden=true; }catch(e){}
  if(confirmResolve){ const r=confirmResolve; confirmResolve=null; r(v); }
}
function setCompileStatus(txt, cls){
  const el=$("#compileStateEl"); el.textContent=txt;
  el.className="pill "+(cls||"");
}

// ONLINE + PRIVACY: isOnline is true only when the device has internet AND privacy mode is OFF.
// refreshOnline repaints the net pill and AI hint. The online and offline events below keep them
// live. Privacy mode is a violet theme plus a kill switch: every AI entry point checks it first.
// HOW TO MODIFY: to add a network feature, gate it with if (!isOnline()) and show the offline toast.
// ---------- online/offline + privacy mode ----------
function isOnline(){ return navigator.onLine && !privacyMode; }
function loadPrivacy(){ try{ return localStorage.getItem(PRIV_KEY)==="1"; }catch(e){ return false; } }
function togglePrivacy(){ applyPrivacy(!privacyMode); try{ logEvent("privacy",privacyMode?"Privacy mode ON — AI stopped, everything stays on-device":"Privacy mode OFF — AI available (needs internet)"); }catch(e){} }
function applyPrivacy(on, opts){
  privacyMode = !!on;
  try{ localStorage.setItem(PRIV_KEY, privacyMode?"1":"0"); }catch(e){}
  try{ document.documentElement.setAttribute("data-privacy", privacyMode?"on":"off"); }catch(e){}
  try{
    let m=document.querySelector('meta[name="theme-color"]');
    if(!m){ m=document.createElement("meta"); m.name="theme-color"; document.head.appendChild(m); }
    m.content = privacyMode ? "#e8e0f6" : (currentTheme==="light" ? "#f3f6f7" : "#052128");
  }catch(e){}
  try{ if(editor) editor.setOption("theme", (privacyMode||currentTheme==="light")?"default":"material-darker"); }catch(e){}
  updatePrivacyUI();
  refreshOnline();
  if(!(opts&&opts.silent)) toast(privacyMode ? "🔒 Privacy mode ON — AI stopped, fully on-device" : "🔓 Privacy mode OFF — back to normal, AI available");
}
function updatePrivacyUI(){
  try{
    const b=$("#privacyLogoBtn"); if(b) b.classList.toggle("priv", privacyMode);
    const s=$("#privacySwitch"); if(s) s.setAttribute("aria-checked", String(privacyMode));
    const t=$("#privacyStateEl"); if(t) t.textContent = privacyMode?"ON":"OFF";
  }catch(e){}
}
function privacyNotice(){
  toast("🔒 Privacy mode is on — AI is disabled");
  try{
    if($("#aiPanel").classList.contains("open"))
      aiAdd("bot","🔒 Privacy mode is ON: all AI features are stopped and the editor is fully on-device. Click the BoronTeX logo in the Info tab (or the Privacy switch) to turn it off and use AI again.");
  }catch(e){}
}
function openAI(){
  if(privacyMode){ privacyNotice(); return; }
  setAIPanel(!$("#aiPanel").classList.contains("open"));
}
function setAIPanel(open){
  $("#aiPanel").classList.toggle("open", open);
  try{ document.body.classList.toggle("ai-open", open); }catch(e){}
}
function refreshOnline(){
  const on = navigator.onLine;
  $("#netDot").className = "dot"+((on&&!privacyMode)?"":(privacyMode&&on?" priv":" off"));
  const p=$("#netPill");
  if(privacyMode&&on){ p.textContent="● privacy"; p.className="pill priv"; }
  else { p.textContent = on? "● online" : "● offline"; p.className = "pill "+(on?"ok":"warn"); }
  $("#aiHintEl").textContent = privacyMode ? "Privacy mode — AI disabled, everything stays on-device" : (on ? "AI online — ask anything about LaTeX" : "Offline — editing & PDF still work, AI needs internet");
}
window.addEventListener("online",()=>{ try{ logEvent("net","Network connected"); }catch(e){} refreshOnline(); });
window.addEventListener("offline",()=>{ try{ logEvent("net","Network lost — fully offline mode"); }catch(e){} refreshOnline(); });

// ---------- linter ----------
// LINTER: scans the LaTeX WITHOUT compiling and returns issues like unclosed braces,
// mismatched begin and end pairs, and odd dollar signs. Never throws, never edits your text.
// HOW TO MODIFY: to add a check, push t warn or t err with a short message into issues.
function lint(tex){
  const issues=[];
  if(!/\\documentclass/.test(tex)) issues.push({t:"warn", msg:"Missing \\documentclass — added implicitly for preview."});
  if(!/\\begin\{document\}/.test(tex)) issues.push({t:"warn", msg:"Missing \\begin{document} — preview wraps content automatically."});
  // brace balance
  let depth=0, line=1, lineStart=0;
  const stack=[];
  for(let i=0;i<tex.length;i++){
    const c=tex[i];
    if(c==="\n"){line++;lineStart=i+1;continue;}
    if(c==="\\" ){i++;continue;} // skip escaped
    if(c==="{"){depth++;stack.push(line);}
    if(c==="}"){
      depth--;
      if(depth<0){issues.push({t:"err",msg:`Unmatched } on line ${line}`});depth=0;}
      else stack.pop();
    }
  }
  if(depth>0) issues.push({t:"err",msg:`${depth} unclosed { brace(s) — opened near line(s) ${stack.slice(-3).join(", ")}`});
  // begin/end match (with line numbers so an unclosed env is easy to find)
  const lineOf=function(idx){ let l=1; for(let i=0;i<idx;i++) if(tex[i]==="\n") l++; return l; };
  const beginMarks=[...tex.matchAll(/\\begin\{([a-zA-Z*]+)\}/g)].map(m=>({name:m[1],line:lineOf(m.index||0)}));
  const endMarks=[...tex.matchAll(/\\end\{([a-zA-Z*]+)\}/g)].map(m=>({name:m[1],line:lineOf(m.index||0)}));
  const bc={}, ec={};
  beginMarks.forEach(b=>bc[b.name]=(bc[b.name]||0)+1); endMarks.forEach(b=>ec[b.name]=(ec[b.name]||0)+1);
  const all=new Set([...Object.keys(bc),...Object.keys(ec)]);
  all.forEach(k=>{
    if((bc[k]||0)!==(ec[k]||0)){
      const bl=beginMarks.filter(x=>x.name===k).map(x=>x.line).slice(0,3).join(", ")||"?";
      const el=endMarks.filter(x=>x.name===k).map(x=>x.line).slice(0,3).join(", ")||"?";
      issues.push({t:"err",msg:`\\begin{${k}} ×${bc[k]||0} (line ${bl}) vs \\end{${k}} ×${ec[k]||0} (line ${el}) — mismatch`});
    }
  });
  // common typos
  if(/\\lable\{/.test(tex)) issues.push({t:"warn",msg:"Did you mean \\label (found \\lable)?"});
  if(/\\ref\{[^}]*$/.test(tex)) issues.push({t:"warn",msg:"Possible unterminated \\ref{...}"});
  // unbalanced inline math: strip escaped \$ and paired $$, then count lone $
  try{
    const noD=tex.replace(/\\\$/g,"").replace(/\$\$/g,"");
    const lone=(noD.match(/[^\\]\$/g)||[]).length+(noD[0]==="$"?1:0);
    if(lone%2===1) issues.push({t:"warn",msg:"Odd number of $ — an inline-math $…$ may be unclosed."});
  }catch(e){}
  return issues;
}
// LOGS TAB: paints compile time, the issue list, spelling line, session log, and Download/Clear.
// Also colors the status pill. HOW TO MODIFY: to show a new hint, append one more div here.
function renderLogs(issues, ms){
  const el=$("#logEl");
  let h=`<div>compile: <span class="ok">${ms} ms</span> · ${new Date().toLocaleTimeString()} · engine: latex.js + KaTeX (client-side, offline-capable)</div>`;
  if(!issues.length) h+=`<div class="ok">✓ No issues found. Ready to export PDF.</div>`;
  issues.forEach(i=>{ h+=`<div class="${i.t==="err"?"err":"warn"}">${i.t==="err"?"✕":"⚠"} ${escapeHtml(i.msg)}</div>`; });
  h+=`<div id="spellLine" style="margin-top:6px"></div>`;
  h+=`<div style="margin-top:8px;color:var(--muted)">Tip: full TeX (tikz/minted/bibtex) needs a server compiler. This editor renders article math, sections, lists, tables, figures & cross-refs locally — enough for 95% of documents, fully offline.</div>`;
  h+=`<div style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px"><div style="display:flex;gap:8px;align-items:center;margin-bottom:4px;flex-wrap:wrap"><b style="white-space:nowrap">Session log</b><span class="logsub" style="color:var(--muted);font-size:11px">local only · newest first · AI is always labelled "AI"</span><span style="flex:1"></span><button class="btn small" data-logdl="1">Download log</button><button class="btn small" data-logclear="1">Clear</button></div><div id="appLogBox"></div></div>`;
  el.innerHTML=h;
  try{ updateSpellLine(); }catch(e){}
  try{ renderAppLog(); }catch(e){}
  const nErr=issues.filter(i=>i.t==="err").length;
  setCompileStatus(nErr? nErr+" error(s)" : "✓ compiled", nErr?"warn":"ok");
}
// SESSION LOG: privacy-first diagnostics. Entries live in page memory ONLY, capped at 300,
// never saved or uploaded, and never contain document text, prompts, or file names. AI is
// always labelled exactly AI. downloadAppLog exports a timestamped text file for bug reports.
// ---------- session event log (privacy-first diagnostics) ----------
// PRIVACY CONTRACT (this app is privacy-focused): entries live ONLY in this
// page's memory — never localStorage, never uploaded anywhere. Messages must
// NEVER contain document text, prompts, filenames, or model names. The AI
// service is always labelled exactly "AI".
const APPLOG_MAX=300;
const appLog=[];
let lastIssuesSig=null, lastHadIssues=false;
function logEvent(type,msg){
  try{
    appLog.push({t:new Date().toISOString(), type:String(type||"info"), msg:String(msg||"")});
    if(appLog.length>APPLOG_MAX) appLog.splice(0,appLog.length-APPLOG_MAX);
  }catch(e){}
  try{ renderAppLog(); }catch(e){}
}
function renderAppLog(){
  const box=$("#appLogBox"); if(!box) return;
  if(!appLog.length){ box.innerHTML=`<div style="color:var(--muted)">No events yet — compile, export, or use AI and they will appear here.</div>`; return; }
  box.innerHTML=appLog.slice(-60).reverse().map(e=>{
    let cls="infoT";
    if(e.type==="err") cls="err"; else if(e.type==="warn") cls="warn";
    else if(e.type==="ai") cls="aiT"; else if(e.type==="net") cls="netT";
    else if(e.type==="export"||e.type==="privacy") cls="ok";
    let lt=e.t; try{ lt=new Date(e.t).toLocaleTimeString(); }catch(_){}
    return `<div><span style="color:var(--muted)">`+lt+`</span> <b class="`+cls+`">`+e.type.toUpperCase()+`</b> `+escapeHtml(e.msg)+`</div>`;
  }).join("");
}
function downloadAppLog(){
  // local-only diagnostic dump for error / network / AI-access analysis
  let typos=0; try{ typos=(spellState&&spellState.words?spellState.words.length:0)||0; }catch(e){}
  const L=[];
  L.push("BoronTeX session log — local-only diagnostic dump");
  L.push("Exported: "+new Date().toISOString());
  L.push("Privacy mode: "+(privacyMode?"ON (AI disabled, fully on-device)":"OFF")+" · Network: "+(navigator.onLine?"online":"offline"));
  L.push("Possible typos right now: "+typos+" (words omitted for privacy)");
  L.push("Privacy note: this file never contains document text, prompts, filenames, or model names.");
  L.push("Entries: "+appLog.length+" (in-memory only, newest last)");
  L.push("---");
  appLog.forEach(e=>L.push("["+e.t+"] ["+e.type.toUpperCase()+"] "+e.msg));
  const d=new Date(), p=n=>String(n).padStart(2,"0");
  downloadText(L.join("\n"),"borontex-log-"+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+"-"+p(d.getHours())+p(d.getMinutes())+".txt","text/plain");
  logEvent("export","Session log downloaded ("+appLog.length+" entries)");
}
// SAFETY: escapeHtml neutralizes user text before it becomes HTML, which blocks script
// injection from AI answers, log lines, and link text. HOW TO MODIFY: run EVERY untrusted
// string through this before innerHTML. The url and href builders additionally allow http
// https mailto and ftp only, so javascript colon links can never execute.
function escapeHtml(s){return String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}

// ---------- live compile ----------
// PREAMBLE SPLIT: pulls title, author, date out for the header, and returns the body between
// begin document and end document. If those are missing, preamble commands are stripped so
// the preview still renders. HOW TO MODIFY: leave alone unless new header fields are needed.
function stripPreamble(tex){
  // extract body between document env; keep title/author for header rendering
  let title="", author="", date="";
  const mt=/\\title\{([\s\S]*?)\}/.exec(tex); if(mt) title=mt[1];
  const ma=/\\author\{([\s\S]*?)\}/.exec(tex); if(ma) author=ma[1];
  const md=/\\date\{([\s\S]*?)\}/.exec(tex); if(md) date=md[1];
  let body=tex;
  const m=tex.match(/\\begin\{document\}([\s\S]*)\\end\{document\}/);
  if(m) body=m[1];
  else {
    // remove preamble lines
    body=body.replace(/\\documentclass[^\n]*\n?/g,"").replace(/\\usepackage[^\n]*\n?/g,"").replace(/\\geometry[^\n]*\n?/g,"").replace(/\\title[^\n]*\n?/g,"").replace(/\\author[^\n]*\n?/g,"").replace(/\\date[^\n]*\n?/g,"");
  }
  return {title, author, date, body};
}

// COMPILE: the heart of the app. Lints, then renders with latex.js when possible, else the
// built-in fallback. TikZ pages skip latex.js by design. Then KaTeX renders math, figures resolve,
// zoom and counts update, logs and the session history refresh. Guarded by isCompiling so fast
// typing never stacks renders. HOW TO MODIFY: to support a new environment, teach smartTexToHtml
// below, not this function.
function compileNow(){
  if(isCompiling) return;
  isCompiling=true;
  const t0=performance.now();
  const tex=getCode();
  const issues=lint(tex);
  try{
    const {title,author,date,body}=stripPreamble(tex);
    let html="";
    // latex.js cannot parse tikzpicture — route TikZ docs through the built-in renderer (async TikZ pass follows)
    if (window.latexjs && !/\\begin\{tikzpicture\}/.test(body)){
      try{
        const gen=new latexjs.HtmlGenerator({hyphenate:false});
        // wrap minimal doc so latex.js understands sections/math
        const wrapped=`\\documentclass{article}\n\\begin{document}\n${body}\n\\end{document}`;
        const doc=latexjs.parse(wrapped,{generator:gen});
        // doc is DocumentFragment-ish; serialize
        const div=document.createElement("div");
        div.appendChild(doc.domFragment());
        html=div.innerHTML;
        if(/\\begin\{(tabular|center)\}/.test(html)){ html=smartTexToHtml(body); }
      }catch(e){
        html=smartTexToHtml(body);
      }
    } else if(/\\begin\{tikzpicture\}/.test(body)){
      html=smartTexToHtml(body); // TikZ docs bypass latex.js by design — no warning needed
    } else {
      html=smartTexToHtml(body);
      issues.push({t:"warn",msg:"latex.js CDN not loaded (offline first-load?) — using built-in renderer."});
    }
    // header (clean TeX commands for display)
    let header="";
    if(title||author||date){
      const ct=String(title||"Untitled").replace(/\\(LaTeX|TeX)(?![a-zA-Z])/g,"LaTeX").replace(/\\/g,"").replace(/[{}]/g,"").trim()||"Untitled";
      const ca=String(author||"").replace(/\\/g,"").replace(/[{}]/g,"").trim();
      const cd=String(date||"").indexOf("today")>=0?new Date().toLocaleDateString():String(date||"").replace(/\\/g,"").replace(/[{}]/g,"").trim();
      header=`<div style="text-align:center;margin-bottom:1.2em"><div style="font-size:26px;font-weight:700">${escapeHtml(ct)}</div>${ca?`<div style="margin-top:6px">${escapeHtml(ca)}</div>`:""}${cd?`<div style="color:#555;font-size:13px">${escapeHtml(cd)}</div>`:""}<hr/></div>`;
    }
    $("#previewDoc").innerHTML=header+html;
    resolveFigurePlaceholders();
    try{ const r=resolveTikzBlocks(); if(r&&r.catch) r.catch(()=>{}); }catch(e){} // async: swaps .tikz-src placeholders for real TikZ graphics
    // math via KaTeX auto-render
    try{
      if(window.renderMathInElement){
        renderMathInElement($("#previewDoc"),{delimiters:[
          {left:"$$",right:"$$",display:true},{left:"\\[",right:"\\]",display:true},
          {left:"$",right:"$",display:false},{left:"\\(",right:"\\)",display:false}
        ],throwOnError:false});
      }
    }catch(e){}
    applyZoom();
    updateCounts(tex);
  }catch(e){
    issues.push({t:"err",msg:"Render crash: "+(e.message||e)});
  }
  const ms=Math.round(performance.now()-t0);
  lastCompileMs=ms;
  renderLogs(issues, ms);
  try{ telemetryPush(TELEMETRY.compiles,{t:new Date().toISOString(),ms:ms,issues:issues.length,errs:issues.filter(function(i){return i&&i.t==="err";}).length,codeLen:tex.length},TELEMETRY_MAX.compiles); }catch(e){}
  try{
    const sig=issues.map(i=>i.t+":"+i.msg).join("|");
    if(sig!==lastIssuesSig){
      lastIssuesSig=sig;
      issues.forEach(i=>logEvent(i.t==="err"?"err":"warn",i.msg));
      if(!issues.length&&lastHadIssues) logEvent("info","Document is clean — all errors resolved");
    }
    lastHadIssues=issues.length>0;
  }catch(e){}
  isCompiling=false;
}

// FALLBACK RENDERER: converts LaTeX to HTML when latex.js cannot. ORDER MATTERS: math and
// tikzpicture are stashed behind placeholders first so later steps cannot mangle them, text is
// escaped, commands become tags, placeholders are restored last. HOW TO MODIFY: add a replace
// for a new command, and stash any dollar-sign content the same way math is stashed.
function smartTexToHtml(body){
  const maths=[];
  const tikzSrc=[];
  let s=body;
  // stash tikzpicture envs FIRST (before math/comment handling) so their source stays intact
  s=s.replace(/\\begin\{tikzpicture\}(\[[^\]]*\])?([\s\S]*?)\\end\{tikzpicture\}/g,(m)=>{ tikzSrc.push(m); return "\u0000TIKZ"+(tikzSrc.length-1)+"\u0000"; });
  // math environments -> KaTeX-friendly delimiters (latex.js throws on these,
  // so they always reach this fallback; stash below keeps raw & ^ _ intact).
  // Display envs are wrapped in an .eqwrap flex row (sentinels survive escaping
  // and are restored post-escape); numbered envs get an auto (n) marker.
  let eqNo=0;
  const eqWrap=(inner,numbered)=>{
    let tag="";
    if(numbered){ eqNo++; tag="\u0000EQNO"+eqNo+"\u0000"; }
    return "\u0000EQB\u0000"+inner+tag+"\u0000EQE\u0000";
  };
  s=s.replace(/\\begin\{equation\*\}([\s\S]*?)\\end\{equation\*\}/g,(m,i)=>eqWrap(`$$`+i+`$$`,false));
  s=s.replace(/\\begin\{equation\}([\s\S]*?)\\end\{equation\}/g,(m,i)=>eqWrap(`$$`+i+`$$`,true));
  s=s.replace(/\\begin\{align\*\}([\s\S]*?)\\end\{align\*\}/g,(m,i)=>eqWrap(`$$\\begin{aligned}`+i+`\\end{aligned}$$`,false));
  s=s.replace(/\\begin\{align\}([\s\S]*?)\\end\{align\}/g,(m,i)=>eqWrap(`$$\\begin{aligned}`+i+`\\end{aligned}$$`,true));
  s=s.replace(/\\begin\{gather\*\}([\s\S]*?)\\end\{gather\*\}/g,(m,i)=>eqWrap(`$$\\begin{gathered}`+i+`\\end{gathered}$$`,false));
  s=s.replace(/\\begin\{gather\}([\s\S]*?)\\end\{gather\}/g,(m,i)=>eqWrap(`$$\\begin{gathered}`+i+`\\end{gathered}$$`,true));
  s=s.replace(/\\begin\{(multline|eqnarray)\*?\}([\s\S]*?)\\end\{\1\*?\}/g,(m,e,i)=>eqWrap(`$$\\begin{aligned}`+i+`\\end{aligned}$$`,!m.includes("*")));
  s=s.replace(/\\begin\{displaymath\}([\s\S]*?)\\end\{displaymath\}/g,(m,i)=>eqWrap(`$$`+i+`$$`,false));
  s=s.replace(/\\begin\{math\}([\s\S]*?)\\end\{math\}/g,(m,i)=>`\\(`+i+`\\)`);
  s=s.replace(/\$\$([\s\S]*?)\$\$/g,(m)=>{ maths.push(m); return "\u0000MATH"+(maths.length-1)+"\u0000"; });
  s=s.replace(/\\\[([\s\S]*?)\\\]/g,(m)=>{ maths.push(m); return "\u0000MATH"+(maths.length-1)+"\u0000"; });
  s=s.replace(/\\\(([\s\S]*?)\\\)/g,(m)=>{ maths.push(m); return "\u0000MATH"+(maths.length-1)+"\u0000"; });
  s=s.replace(/\$([^$\n]+?)\$/g,(m)=>{ maths.push(m); return "\u0000MATH"+(maths.length-1)+"\u0000"; });
  s=s.replace(/^%.*$/gm,"");
  s=s.replace(/\r/g,"");
  let h=escapeHtml(s);
  h=h.replace(/\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/g,(m,i)=>`<div style="margin:1em 2em;font-size:.93em;color:#333;border-left:3px solid #0c5263;padding-left:12px">`+i.trim()+`</div>`);
  h=h.replace(/\\maketitle/g,"");
  h=h.replace(/\\tableofcontents/g,`<div style="background:#f3f6f7;border:1px solid #ddd;padding:10px 14px;border-radius:8px;color:#444">Table of contents — add sections to build it.</div>`);
  h=h.replace(/\\section\*?\{([^}]*)\}/g,(m,t)=>`<h2 style="margin:1.1em 0 .4em">`+t+`</h2>`);
  h=h.replace(/\\chapter\*?\{([^}]*)\}/g,(m,t)=>`<h1 style="margin:1.2em 0 .5em;font-size:1.5em">`+t+`</h1>`);
  h=h.replace(/\\part\*?\{([^}]*)\}/g,(m,t)=>`<h1 style="text-align:center;margin:1.2em 0 .5em;font-size:1.5em">`+t+`</h1>`);
  h=h.replace(/\\subsection\*?\{([^}]*)\}/g,(m,t)=>`<h3 style="margin:1em 0 .3em">`+t+`</h3>`);
  h=h.replace(/\\subsubsection\*?\{([^}]*)\}/g,(m,t)=>`<h4 style="margin:.9em 0 .3em">`+t+`</h4>`);
  h=h.replace(/\\begin\{itemize\*?\}([\s\S]*?)\\end\{itemize\*?\}/g,(m,i)=>`<ul>`+i.split(/\\item\b/).filter(x=>x.trim()).map(x=>`<li>`+x.trim()+`</li>`).join("")+`</ul>`);
  h=h.replace(/\\begin\{enumerate\*?\}([\s\S]*?)\\end\{enumerate\*?\}/g,(m,i)=>`<ol>`+i.split(/\\item\b/).filter(x=>x.trim()).map(x=>`<li>`+x.trim()+`</li>`).join("")+`</ol>`);
  h=h.replace(/\\begin\{description\*?\}([\s\S]*?)\\end\{description\*?\}/g,(m,i)=>`<dl>`+i.split(/\\item\[/).filter(x=>x.trim()).map(x=>{ const k=x.indexOf("]"); const t=k>=0?x.slice(0,k):""; const d=k>=0?x.slice(k+1):x; return `<dt style="font-weight:700">`+t+`</dt><dd style="margin:0 0 6px 18px">`+d.trim()+`</dd>`; }).join("")+`</dl>`);
  h=h.replace(/\\begin\{thebibliography\}\{[^{}]*\}([\s\S]*?)\\end\{thebibliography\}/g,(m,i)=>`<h3 style="margin:1em 0 .3em">References</h3><ol>`+i.split(/\\bibitem\b/).filter(x=>x.trim()).map(x=>{ const mm=/^\{([^}]*)\}\s*([\s\S]*)$/.exec(x); return `<li>`+(mm?mm[2].trim()+` [`+mm[1]+`]`:x.trim())+`</li>`; }).join("")+`</ol>`);
  h=h.replace(/\\begin\{center\}([\s\S]*?)\\end\{center\}/g,(m,i)=>`<div style="text-align:center">`+i+`</div>`);
  h=h.replace(/\\begin\{frame\}(\{([^}]*)\})?([\s\S]*?)\\end\{frame\}/g,(m,t,ti,i)=>`<div style="border:1px solid #9ebac1;border-radius:10px;padding:12px 16px;margin:12px 0;background:#f3f6f7">`+(ti?`<div style="font-weight:700;font-size:1.05em;margin-bottom:6px">`+ti+`</div>`:"")+i+`</div>`);
  h=h.replace(/\\begin\{(theorem|lemma|proposition|corollary)\}(\[[^\]]*\])?([\s\S]*?)\\end\{\1\}/g,(m,e,o,i)=>`<div style="border-left:3px solid #22d3ee;background:#f2fdff;padding:8px 12px;margin:10px 0"><b style="text-transform:capitalize">`+e+`.</b> `+i+`</div>`);
  h=h.replace(/\\begin\{(proof|remark|example|definition)\}(\[[^\]]*\])?([\s\S]*?)\\end\{\1\}/g,(m,e,o,i)=>`<div style="border-left:3px solid #a855f7;background:#faf5ff;padding:8px 12px;margin:10px 0"><b style="text-transform:capitalize">`+e+`.</b> `+i+`</div>`);
  h=h.replace(/\\(titlepage|tableofcontents)\b/g,(m)=>m.indexOf("table")>=0?m:`<div style="text-align:center;color:#555">— title page —</div>`);
  h=h.replace(/\\usetheme\{[^}]*\}/g,"").replace(/\\beamertemplate[^ \n]*/g,"");
  h=h.replace(/\\begin\{quote\}([\s\S]*?)\\end\{quote\}/g,(m,i)=>`<blockquote>`+i+`</blockquote>`);
  h=h.replace(/\\begin\{verbatim\}([\s\S]*?)\\end\{verbatim\}/g,(m,i)=>`<pre>`+i+`</pre>`);
  h=h.replace(/\\begin\{tabular\}(\{[^{}]*\})?([\s\S]*?)\\end\{tabular\}/g,(m,colspec,inner)=>{
    inner=inner.replace(/\\&amp;/g,"__AMP__");
    // \multicolumn{n}{spec}{text} spans columns — keep just the text so no raw
    // command leaks into the preview (same for the common \multirow forms).
    inner=inner.replace(/\\multicolumn\{[^{}]*\}\{[^{}]*\}\{([^{}]*)\}/g,"$1");
    inner=inner.replace(/\\multirow(\[[^\]]*\])?\{[^{}]*\}\{[^{}]*\}\{([^{}]*)\}/g,"$2");
    const rows=inner.split(/\\\\/).map(r=>r.trim()).filter(r=>r && !/^\\(hline|toprule|midrule|bottomrule|hdashline|cmidrule(\{[^{}]*\})?)$/.test(r));
    const trows=rows.map(r=>{
      const cells=r.split(/&amp;/).map(c=>c.replace(/\\(hline|toprule|midrule|bottomrule|hdashline)/g,"").replace(/\\cmidrule\{[^{}]*\}/g,"").replace(/__AMP__/g,"&").trim());
      return "<tr>"+cells.map(c=>`<td style="border:1px solid #999;padding:5px 10px">`+c+`</td>`).join("")+"</tr>";
    }).join("");
    return `<table style="border-collapse:collapse;margin:10px auto">`+trows+`</table>`;
  });
  h=h.replace(/\\url\{([^}]*)\}/g,(m,u)=>{ u=String(u).trim(); if(!/^(https?:|mailto:|ftp:)/i.test(u)) return escapeHtml(u); return `<a href="`+escapeHtml(u)+`" target="_blank" rel="noopener">`+escapeHtml(u)+`</a>`; });
  h=h.replace(/\\href\{([^}]*)\}\{([^}]*)\}/g,(m,u,t)=>{ u=String(u).trim(); if(!/^(https?:|mailto:|ftp:)/i.test(u)) return escapeHtml(t); return `<a href="`+escapeHtml(u)+`" target="_blank" rel="noopener">`+escapeHtml(t)+`</a>`; });
  const footnotes=[];
  h=h.replace(/\\footnote\{([^}]*)\}/g,(m,t)=>{ footnotes.push(t); return `<sup>[`+footnotes.length+`]</sup>`; });
  h=h.replace(/\\includegraphics(\[[^\]]*\])?\{([^}]*)\}/g,(m,o,f)=>{
    const hit=figCache.get(figKey(f));
    if(hit) return `<img src="`+hit+`" alt="figure `+escapeHtml(f)+`" style="max-width:88%;height:auto;border-radius:8px;margin:10px auto;display:block;background:#fff">`;
    return `<div style="border:1px dashed #999;border-radius:8px;padding:10px;color:#555">[image: `+f+`] — generate it in Media Studio, then Insert figure</div>`;
  });
  h=h.replace(/\\begin\{figure\}(\[[^\]]*\])?([\s\S]*?)\\end\{figure\*?\}/g,(m,o,i)=>`<figure style="text-align:center;margin:14px 0">`+i+`</figure>`);
  h=h.replace(/\\caption\{([^}]*)\}/g,(m,t)=>`<figcaption style="font-size:.9em;color:#444">Figure: `+t+`</figcaption>`);
  h=h.replace(/\\textemdash/g,"—").replace(/\\textendash/g,"–").replace(/\\ldots/g,"…");
  h=h.replace(/\\textbf\{([^}]*)\}/g,"<b>$1</b>").replace(/\\textit\{([^}]*)\}/g,"<i>$1</i>").replace(/\\emph\{([^}]*)\}/g,"<em>$1</em>").replace(/\\texttt\{([^}]*)\}/g,"<code>$1</code>").replace(/\\underline\{([^}]*)\}/g,"<u>$1</u>");
  h=h.replace(/\\textsf\{([^}]*)\}/g,"$1").replace(/\\text(sc|sl|tt|bf|it|rm|md|up)\{([^}]*)\}/g,"$2");
  h=h.replace(/\{\\(Large|LARGE|huge|Huge)\s+([^}]*)\}/g,`<span style="font-size:1.35em;font-weight:700">$2</span>`).replace(/\{\\(large|normalsize)\s+([^}]*)\}/g,"$2").replace(/\{\\(tiny|scriptsize|footnotesize|small)\s+([^}]*)\}/g,`<span style="font-size:.85em">$2</span>`);
  h=h.replace(/\\(LaTeX|TeX)(?![a-zA-Z])/g,"LaTeX").replace(/\\today(?![a-zA-Z])/g,"DATE_TODAY");
  h=h.replace(/\\%/g,"__PCT__").replace(/\\&/g,"__AMP2__").replace(/\\_/g,"__US__").replace(/\\\$/g,"$").replace(/\\ /g," ").replace(/\\,/g," ").replace(/~/g," ").replace(/---/g,"—").replace(/--/g,"–");
  h=h.replace(/\\label\{([^}]*)\}/g,"").replace(/\\(ref|cite)\{([^}]*)\}/g,"[$2]").replace(/\\(hline|noindent|newpage|clearpage|bigskip|medskip|smallskip|hfill|vfill|centering)\b/g,"").replace(/\\(hspace|vspace)\*?\{[^}]*\}/g,"").replace(/\\\\\[[^\]]*\]/g,"<br>").replace(/\\\\/g,"<br>");
  h=h.replace(/__PCT__/g,"%").replace(/__AMP2__/g,"&").replace(/__US__/g,"_");
  // restore tikz placeholders BEFORE paragraph splitting so they stay standalone block divs
  h=h.replace(/\u0000TIKZ(\d+)\u0000/g,(m,i)=>`<div class="tikz-src" data-tikz="`+i+`"><div style="border:1px dashed #999;border-radius:8px;padding:14px;text-align:center;color:#555;font-size:13px">Rendering TikZ diagram…</div></div>`);
  h=h.split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean).map(p=>{
    if(/^\s*<(h2|h3|h4|ul|ol|table|figure|blockquote|pre|div)/.test(p)||p.indexOf("\u0000EQB\u0000")===0) return p;
    return `<p style="margin:.55em 0">`+p.replace(/\n/g,"<br>")+`</p>`;
  }).join("\n");
  if(footnotes.length) h+=`<div style="margin-top:1em;border-top:1px solid #999;padding-top:6px;font-size:.88em"><b>Notes</b><ol style="margin:6px 0 0 18px">`+footnotes.map(f=>`<li>`+f+`</li>`).join("")+`</ol></div>`;
  h=h.replace(/DATE_TODAY/g,new Date().toLocaleDateString());
  h=h.replace(/\u0000EQB\u0000/g,`<div class="eqwrap">`);
  h=h.replace(/\u0000EQE\u0000/g,`</div>`);
  h=h.replace(/\u0000EQNO(\d+)\u0000/g,(m,n)=>`<span class="eqno">(`+n+`)</span>`);
  h=h.replace(/\u0000MATH(\d+)\u0000/g,(m,i)=>maths[+i]);
  lastTikzSources=tikzSrc; // consumed async by resolveTikzBlocks() right after compile
  return h;
}
function fallbackTexToHtml(body){ return smartTexToHtml(body); }

// STATUS + AUTOSAVE: updateCounts paints words, chars, compile ms, and cursor line. onCodeChanged
// below debounces typing by 650ms, then recompiles and silently autosaves. HOW TO MODIFY: to
// change autosave speed, edit the 650. To add a counter, extend the wcEl line.
function updateCounts(tex){
  const words=(tex.replace(/%.*$/gm,"").match(/[A-Za-z0-9\\]+/g)||[]).length;
  $("#wcEl").innerHTML=`Words <b>${words}</b> · Chars <b>${tex.length}</b> · <b>${lastCompileMs} ms</b>`;
  const pos = editor? editor.getDoc().getCursor() : {line:0,ch:0};
  $("#curEl").textContent=`Ln ${pos.line+1}, Col ${pos.ch+1}`;
}

function onCodeChanged(){
  if(editor) updateCounts(editor.getValue());
  if(!autoCompile) return;
  clearTimeout(compileTimer);
  compileTimer=setTimeout(()=>{ compileNow(); saveLocal(true); $("#saveStateEl").textContent="Autosaved "+new Date().toLocaleTimeString(); },650);
}

// ---------- PDF export (offline-capable, client-side) ----------
// EXPORT: exportPDF clones the preview into an off-screen white page and saves a PDF on-device
// (html2pdf). If the library is not cached it falls back to the print dialog, and any crash
// also falls back to print, so export never dead-ends. exportHTML saves a standalone page.
// downloadText saves any text file. texFileName forces the tex extension.
async function exportPDF(){
  const tex=getCode();
  if(!tex.trim()){toast("Nothing to export");return;}
  compileNow();
  toast("Rendering PDF…");
  try{ logEvent("export","PDF export started"); }catch(e){}
  setCompileStatus("rendering PDF…","warn");
  try{
    if(window.html2pdf){
      const src=$("#previewDoc").cloneNode(true);
      const holder=document.createElement("div");
      // off-screen: html2canvas needs layout, but the white render surface must never flash on screen
      holder.style.cssText="position:absolute;left:-10000px;top:0;background:#fff;color:#111;padding:10px;";
      const page=document.createElement("div");
      page.style.cssText="background:#fff;color:#111;font-family:Georgia,serif;font-size:12.5px;line-height:1.65;padding:36px 40px;width:760px;";
      page.innerHTML=src.innerHTML;
      holder.appendChild(page);
      document.body.appendChild(holder);
      // inline katex spans keep styles (katex css already in page)
      const fname=($("#fileNameInput").value||"document.tex").replace(/\.tex$/i,"")+".pdf";
      await html2pdf().set({
        margin:[12,12,12,12], filename:fname,
        image:{type:"jpeg",quality:0.96}, html2canvas:{scale:2,useCORS:true,backgroundColor:"#ffffff"},
        jsPDF:{unit:"mm",format:"a4",orientation:"portrait"}
      }).from(page).save();
      holder.remove();
      setCompileStatus("✓ PDF saved","ok");
      toast("PDF downloaded ✓ (100% offline)");
      try{ logEvent("export","PDF export finished"); }catch(e){}
    } else {
      // fallback: native print → Save as PDF (always offline)
      toast("PDF lib not cached — using Print → Save as PDF");
      try{ logEvent("export","PDF via system print dialog (PDF library not cached)"); }catch(e){}
      window.print();
      setCompileStatus("✓ compiled","ok");
    }
  }catch(e){
    console.warn(e);
    toast("PDF lib failed — use Print instead");
    try{ logEvent("export","PDF export failed — fell back to print dialog"); }catch(e){}
    window.print();
  }
}
function exportHTML(){
  const body=$("#previewDoc").innerHTML;
  const full=`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml($("#fileNameInput").value||"document")}</title><style>body{font-family:Georgia,serif;max-width:800px;margin:40px auto;padding:0 20px;line-height:1.7}</style></head><body>${body}</body></html>`;
  downloadText(full, ($("#fileNameInput").value||"doc.tex").replace(/\.tex$/i,"")+".html", "text/html");
}
function downloadText(text, filename, mime){
  const b=new Blob([text],{type:mime||"text/plain"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(b); a.download=filename;
  document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},800);
  toast("Downloaded "+filename);
}
function texFileName(){
  // file name from the docname box, always with a .tex extension
  let n=($("#fileNameInput").value||"").trim()||"main.tex";
  if(!/\.tex$/i.test(n)) n+=".tex";
  return n;
}

// ---------- templates ----------
// TEMPLATES: complete starter documents keyed by name (article, report, beamer, cv, letter,
// math, table, homework, exam, poster, invoice, book). loadTemplate asks before replacing long
// work, then compiles. HOW TO MODIFY: add a key with LaTeX text, then add the same name to the
// template dropdown and template list in index.html.
const TEMPLATES={
article:`\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amssymb,geometry}
\\geometry{margin=2.5cm}
\\title{Article Title}
\\author{Author Name}
\\date{\\today}
\\begin{document}
\\maketitle
\\begin{abstract}
Your abstract here.
\\end{abstract}
\\section{Introduction}
Start writing with inline math $a^2+b^2=c^2$ and display math:
$$ E = mc^2 $$
\\section{Method}
\\begin{itemize}
  \\item Step one
  \\item Step two
\\end{itemize}
\\section{Results}
\\begin{center}
\\begin{tabular}{|c|c|}
\\hline
X & Y \\\\ \\hline
1 & 2 \\\\ \\hline
\\end{tabular}
\\end{center}
\\section{Conclusion}
Done.
\\end{document}`,
report:`\\documentclass[12pt]{report}
\\usepackage{amsmath,amssymb,graphicx,hyperref,geometry}
\\geometry{margin=2.5cm}
\\title{Project Report}
\\author{Team}
\\date{\\today}
\\begin{document}
\\maketitle \\tableofcontents
\\chapter{Overview}
Report text here. Equation: $$ \\sum_{i=1}^{n} i = \\frac{n(n+1)}{2} $$
\\chapter{Design}
Details...
\\chapter{Evaluation}
Results...
\\end{document}`,
beamer:`\\documentclass{beamer}
\\usetheme{Madrid}
\\title{Talk Title}
\\author{Speaker}
\\date{\\today}
\\begin{document}
\\begin{frame}
\\titlepage
\\end{frame}
\\begin{frame}{Outline}
\\tableofcontents
\\end{frame}
\\begin{frame}{Main result}
\\begin{theorem}
$ e^{i\\pi} + 1 = 0 $
\\end{theorem}
\\begin{itemize}
  \\item Point one
  \\item Point two
\\end{itemize}
\\end{frame}
\\end{document}`,
cv:`\\documentclass[11pt]{article}
\\usepackage{geometry}
\\geometry{margin=2cm}
\\begin{document}
\\begin{center}
{\\LARGE Your Name} \\\\
email@example.com \\quad | \\quad +00 123 456
\\end{center}
\\section*{Education}
\\textbf{B.Sc. Computer Science} --- University (2022--2026)\\\\
GPA 3.9. Relevant: Algorithms, ML.
\\section*{Experience}
\\textbf{Intern} --- Company (2025)\\\\
Built cool things with \\LaTeX\\ and code.
\\section*{Skills}
Python, JavaScript, \\LaTeX, Git.
\\end{document}`,
letter:`\\documentclass{letter}
\\address{Your Street \\\\ City}
\\signature{Your Name}
\\begin{document}
\\begin{letter}{Recipient \\\\ Their Address}
\\opening{Dear Sir or Madam,}
Thank you for your time. This letter was drafted in BoronTeX and exported to PDF offline.
\\closing{Best regards,}
\\end{letter}
\\end{document}`,
math:`\\documentclass{article}
\\usepackage{amsmath,amssymb,amsthm}
\\newtheorem{theorem}{Theorem}
\\begin{document}
\\section{Math showcase}
Inline $\\alpha, \\beta \\in \\mathbb{R}$, display:
$$ \\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2} $$
$$ \\sum_{k=1}^{n} k^2 = \\frac{n(n+1)(2n+1)}{6} $$
\\begin{theorem}[Pythagoras]
For a right triangle, $a^2+b^2=c^2$.
\\end{theorem}
\\begin{align}
f(x) &= x^2 + 2x + 1 \\\\
&= (x+1)^2
\\end{align}
Matrices: $ A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix} $
\\end{document}`,
table:`\\documentclass{article}
\\usepackage{booktabs,array}
\\begin{document}
\\section{Tables}
\\begin{center}
\\begin{tabular}{lcc}
\\toprule
Name & Score & Grade \\\\
\\midrule
Alice & 95 & A \\\\
Bob & 82 & B \\\\
Carol & 74 & C \\\\
\\bottomrule
\\end{tabular}
\\end{center}
Multi-column:
\\begin{center}
\\begin{tabular}{|c|c|c|}
\\hline
\\multicolumn{3}{|c|}{Header} \\\\ \\hline
1 & 2 & 3 \\\\ \\hline
\\end{tabular}
\\end{center}
\\end{document}`,
homework:`\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amssymb,geometry}
\\geometry{margin=2.5cm}
\\title{Homework 1 --- Calculus}
\\author{Your Name \\\\ ID 12345}
\\date{\\today}
\\begin{document}
\\maketitle
\\section*{Problem 1}
Compute $\\int_0^1 x^2\\,dx$ and show each step.
\\begin{quote}
\\textbf{Solution:} $\\int_0^1 x^2\\,dx = \\left[\\frac{x^3}{3}\\right]_0^1 = \\frac{1}{3}$.
\\end{quote}
\\section*{Problem 2}
Parts:
\\begin{enumerate}
  \\item State the chain rule.
  \\item Differentiate $f(x) = \\sin(x^2)$.
\\end{enumerate}
\\end{document}`,
exam:`\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,geometry}
\\geometry{margin=2.5cm}
\\begin{document}
\\begin{center}
{\\LARGE Midterm Exam} \\\\[4pt]
Calculus I --- 60 minutes, closed book
\\end{center}
\\begin{itemize}
  \\item Write your name on every page.
  \\item Show all working for full credit.
\\end{itemize}
\\section*{Questions}
\\begin{enumerate}
  \\item [10 pts] Evaluate $\\lim_{x\\to 0}\\frac{\\sin x}{x}$.
  \\item [15 pts] Find $\\frac{dy}{dx}$ for $y = x^2 e^x$.
  \\item [15 pts] Compute $\\int x\\cos x\\,dx$.
\\end{enumerate}
\\section*{Rough work}
\\begin{verbatim}
Use this space for calculations.
\\end{verbatim}
\\end{document}`,
poster:`\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,graphicx,geometry}
\\geometry{margin=2cm}
\\begin{document}
\\begin{center}
{\\LARGE Solar Drones for Crop Monitoring} \\\\[4pt]
U. Boissha, M. Hameem --- BoronTeX Lab \\\\[8pt]
\\end{center}
\\section*{Background}
Small drones map fields fast. We test flight time vs payload:
$$ T(p) = \\frac{42}{1 + 0.3p} \\quad \\text{minutes} $$
\\section*{Results}
\\begin{center}
\\begin{tabular}{lcc}
\\toprule
Payload (kg) & Time (min) & Area (ha) \\\\
\\midrule
0 & 42 & 18 \\\\
1 & 32 & 14 \\\\
2 & 26 & 11 \\\\
\\bottomrule
\\end{tabular}
\\end{center}
\\section*{Conclusion}
Light payloads win. Full paper: \\url{https://example.com}.
\\end{document}`,
invoice:`\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{geometry}
\\geometry{margin=2.5cm}
\\begin{document}
\\begin{center}
{\\LARGE Invoice INV-2026-001} \\\\[4pt]
BoronTeX Studio --- billing@example.com
\\end{center}
Bill to: Client Name \\\\
Date: \\today
\\begin{center}
\\begin{tabular}{lcc}
\\toprule
Item & Qty & Amount \\\\
\\midrule
Design work & 10 & \\$800 \\\\
Review round & 2 & \\$150 \\\\
\\midrule
Total & & \\$950 \\\\
\\bottomrule
\\end{tabular}
\\end{center}
Pay within 14 days. Thank you!
\\end{document}`,
book:`\\documentclass{book}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amssymb,graphicx}
\\title{My Book}
\\author{Author Name}
\\begin{document}
\\maketitle \\tableofcontents
\\chapter{Beginnings}
Every book starts somewhere. Inline math $a^2+b^2=c^2$.
\\section{First steps}
\\begin{quote}
A journey of a thousand miles begins with a single step.
\\end{quote}
\\chapter{Methods}
Key equation:
\\begin{equation}
E = mc^2
\\end{equation}
\\end{document}`,
};
function loadTemplate(name){
  if(!TEMPLATES[name]) return;
  const apply=()=>{
    setCode(TEMPLATES[name]);
    compileNow(); saveLocal(true);
    toast("Template loaded: "+name);
  };
  if(getCode().trim().length>50){ askConfirm("Replace current code with template '"+name+"'?").then(ok=>{ if(ok) apply(); }); }
  else apply();
}

// ---------- symbols & snippets ----------
// CLICKABLE CONTENT: SYMBOLS groups click-to-insert characters. SNIPPETS below are longer
// chunks like Equation or Booktabs table. buildSidePanels turns both into clickable cards.
// HOW TO MODIFY: add a pair like [symbol, latex] to a group, or push n name plus c code to SNIPPETS.
const SYMBOLS={
 Greek:[["α","\\alpha"],["β","\\beta"],["γ","\\gamma"],["δ","\\delta"],["ε","\\epsilon"],["θ","\\theta"],["λ","\\lambda"],["μ","\\mu"],["π","\\pi"],["σ","\\sigma"],["φ","\\phi"],["ω","\\omega"],["∞","\\infty"],["∑","\\sum"],["∏","\\prod"],["∫","\\int"]],
 Ops:[["±","\\pm"],["×","\\times"],["÷","\\div"],["√","\\sqrt{}"],["≠","\\neq"],["≤","\\leq"],["≥","\\geq"],["≈","\\approx"],["≡","\\equiv"],["∈","\\in"],["∉","\\notin"],["⊂","\\subset"],["∪","\\cup"],["∩","\\cap"],["∀","\\forall"],["∃","\\exists"]],
 Arrows:[["→","\\to"],["⇒","\\Rightarrow"],["↔","\\leftrightarrow"],["←","\\leftarrow"],["↑","\\uparrow"],["↓","\\downarrow"],["↦","\\mapsto"]],
 Struct:[["§","\\section{}"],["¶","\\paragraph{}"],["•","\\item "],["{}","{}"],["[]","[]"],["$$","$$ $$"],["⁄","\\frac{}{}"]]
};
const SNIPPETS=[
 {n:"Section", c:"\\section{Title}\nContent...\n"},
 {n:"Equation", c:"\\begin{equation}\nE = mc^2\n\\end{equation}\n"},
 {n:"Align", c:"\\begin{align}\nf(x) &= x^2 \\\\\ng(x) &= x+1\n\\end{align}\n"},
 {n:"Itemize", c:"\\begin{itemize}\n  \\item First\n  \\item Second\n\\end{itemize}\n"},
 {n:"Enumerate", c:"\\begin{enumerate}\n  \\item First\n  \\item Second\n\\end{enumerate}\n"},
 {n:"Table", c:"\\begin{center}\n\\begin{tabular}{|c|c|}\n\\hline\nA & B \\\\\n\\hline\n1 & 2 \\\\\n\\hline\n\\end{tabular}\n\\end{center}\n"},
 {n:"Figure", c:"\\begin{figure}[h]\n\\centering\n% \\includegraphics[width=0.7\\linewidth]{image.png}\n\\caption{Caption}\n\\label{fig:1}\n\\end{figure}\n"},
 {n:"Frame (beamer)", c:"\\begin{frame}{Title}\nContent...\n\\end{frame}\n"},
 {n:"Theorem", c:"\\begin{theorem}\nStatement...\n\\end{theorem}\n"},
  {n:"Proof", c:"\\begin{proof}\nProof...\n\\end{proof}\n"},
  {n:"Subsection", c:"\\subsection{Title}\nContent...\n"},
  {n:"Title block", c:"\\title{Title}\n\\author{Author}\n\\date{\\today}\n\\maketitle\n"},
  {n:"Abstract", c:"\\begin{abstract}\nSummary...\n\\end{abstract}\n"},
  {n:"Table of contents", c:"\\tableofcontents\n"},
  {n:"Quote", c:"\\begin{quote}\nQuoted text...\n\\end{quote}\n"},
  {n:"Center", c:"\\begin{center}\nCentered text...\n\\end{center}\n"},
  {n:"Verbatim", c:"\\begin{verbatim}\ncode as-is...\n\\end{verbatim}\n"},
  {n:"Description list", c:"\\begin{description}\n\\item[Term] Definition...\n\\end{description}\n"},
  {n:"Booktabs table", c:"\\begin{center}\n\\begin{tabular}{lcc}\n\\toprule\nName & Score & Grade \\\\\n\\midrule\nAlice & 95 & A \\\\\nBob & 82 & B \\\\\n\\bottomrule\n\\end{tabular}\n\\end{center}\n"},
  {n:"Matrix", c:"$A = \\begin{pmatrix}\na & b \\\\\nc & d\n\\end{pmatrix}$\n"},
  {n:"Cases", c:"$f(x) = \\begin{cases}\n1 & x > 0 \\\\\n0 & x \\le 0\n\\end{cases}$\n"},
  {n:"Footnote", c:"\\footnote{Note text}\n"},
  {n:"Hyperlink", c:"\\url{https://example.com}\n"},
  {n:"Cross-reference", c:"See Figure~\\ref{fig:1}.\n"},
  {n:"References", c:"\\begin{thebibliography}{9}\n\\bibitem{key} Author, \\textit{Title}, 2026.\n\\end{thebibliography}\n"},
];

// AUTOCOMPLETE OVERVIEW: fully offline. Static command and environment lists, a popup that
// follows the cursor, Enter or Tab to accept, arrows to move, Esc to dismiss. No network ever.
// ---------- offline autocomplete (Overleaf-style \command + \begin{env}) ----------
// Fully local: static data below, zero network. Triggers on backslash in the
// CodeMirror editor; ↑↓ navigate, Enter/Tab accept, Esc dismisses.
// AUTOCOMPLETE DATA: every \command the popup can suggest, as name plus insert-text with empty
// braces included. AC_ENVS below lists environment names for use after begin. HOW TO MODIFY: add
// an entry here and it instantly appears while typing. Keep the pipe format name then insert-text.
const AC_CMDS=[
"documentclass|\\documentclass{article}","usepackage|\\usepackage{}",
"title|\\title{}","author|\\author{}","date|\\date{\\today}","maketitle",
"begin|\\begin{}","end|\\end{}",
"section|\\section{}","subsection|\\subsection{}","subsubsection|\\subsubsection{}","paragraph|\\paragraph{}",
"chapter|\\chapter{}","part|\\part{}","tableofcontents","listoffigures","listoftables",
"newpage","clearpage","noindent","par","label|\\label{}",
"ref|\\ref{}","eqref|\\eqref{}","pageref|\\pageref{}","cite|\\cite{}","footnote|\\footnote{}",
"url|\\url{}","href|\\href{}{}",
"textbf|\\textbf{}","textit|\\textit{}","texttt|\\texttt{}","textsl|\\textsl{}","textsc|\\textsc{}",
"underline|\\underline{}","emph|\\emph{}","textrm|\\textrm{}","textsf|\\textsf{}","textnormal|\\textnormal{}",
"tiny","scriptsize","footnotesize","small","normalsize","large","Large","LARGE","huge","Huge",
"textcolor|\\textcolor{}","centering","raggedright","raggedleft",
"hspace|\\hspace{}","vspace|\\vspace{}","quad","qquad",
"frac|\\frac{}{}","dfrac|\\dfrac{}{}","sqrt|\\sqrt{}","sum|\\sum_{}^{}","prod|\\prod_{}^{}",
"int|\\int_{}^{}","iint","oint","lim|\\lim_{}","sup","inf","max","min",
"sin","cos","tan","log","ln","exp","det","arg","dim",
"alpha","beta","gamma","delta","epsilon","varepsilon","zeta","eta","theta","vartheta",
"iota","kappa","lambda","mu","nu","xi","pi","varpi","rho","varrho","sigma","varsigma",
"tau","upsilon","phi","varphi","chi","psi","omega",
"Gamma","Delta","Theta","Lambda","Xi","Pi","Sigma","Upsilon","Phi","Psi","Omega",
"infty","partial","nabla","forall","exists","neg","land","lor","lnot",
"to","mapsto","rightarrow","leftarrow","Rightarrow","Leftarrow","Leftrightarrow","leftrightarrow",
"uparrow","downarrow","Uparrow","Downarrow",
"pm","mp","times","div","cdot","leq","geq","neq","equiv","approx","sim","cong","propto",
"subset","supset","subseteq","supseteq","in","notin","ni","cup","cap","setminus","emptyset","varnothing",
"mid","parallel","perp","star","circ","bullet","diamond",
"dots","cdots","vdots","ddots","ldots",
"hat|\\hat{}","bar|\\bar{}","tilde|\\tilde{}","vec|\\vec{}","dot|\\dot{}","ddot|\\ddot{}","overline|\\overline{}",
"text|\\text{}","mathrm|\\mathrm{}","mathbf|\\mathbf{}","mathcal|\\mathcal{}","mathbb|\\mathbb{}",
"mathit|\\mathit{}","mathsf|\\mathsf{}","mathtt|\\mathtt{}","boldsymbol|\\boldsymbol{}",
"left|\\left(","right|\\right)","langle","rangle","lceil","rceil","lfloor","rfloor","vert","Vert",
"binom|\\binom{}{}","boxed|\\boxed{}","overbrace|\\overbrace{}","underbrace|\\underbrace{}"
];
const AC_ENVS=["document","abstract","itemize","enumerate","description","center","flushleft","flushright",
"quote","quotation","verse","verbatim","figure","figure*","table","table*","tabular","array",
"equation","equation*","align","align*","gather","multline","math","displaymath",
"theorem","lemma","proof","corollary","proposition","definition","remark","example",
"minipage","frame","columns","column","block","thebibliography","titlepage",
"tikzpicture","tikzcd","cases","split","subequations","letter","tabbing","list","trivlist"];
let AC_LIST=null, acState=null;
function acParsed(){
  if(!AC_LIST) AC_LIST=AC_CMDS.map(s=>{ const i=s.indexOf("|"); return i<0?{c:s,ins:"\\"+s}:{c:s.slice(0,i),ins:s.slice(i+1)}; });
  return AC_LIST;
}
function acItems(kind,q){
  q=(q||"").toLowerCase();
  if(kind==="env") return AC_ENVS.filter(e=>e.toLowerCase().startsWith(q)).slice(0,14);
  return acParsed().filter(o=>o.c.toLowerCase().startsWith(q)).slice(0,14);
}
// POPUP WIDGETS: acPopup creates the floating box once. acShow fills and positions it near the
// cursor. acHide closes it. acMove highlights next or previous. acPick replaces the typed prefix
// and lands the cursor inside the braces. All wrapped so a failure just closes the popup.
function acPopup(){ let p=$("#acPopup"); if(!p){ p=document.createElement("div"); p.id="acPopup"; p.hidden=true; document.body.appendChild(p); } return p; }
function acShow(items,kind,start,end){
  const p=acPopup();
  acState={items,kind,start,end,active:0};
  p.innerHTML="";
  items.forEach((it,i)=>{
    const d=document.createElement("div"); d.className="ac-item"+(i===0?" active":"");
    const b=document.createElement("b"); b.textContent=(kind==="env"?"":"\\")+(kind==="env"?it:it.c);
    const s=document.createElement("small");
    const det=kind==="env"?"\\begin{"+it+"}":it.ins;
    s.textContent=det.length>42?det.slice(0,42)+"…":det;
    d.appendChild(b); d.appendChild(s);
    d.onmousedown=(e)=>{ e.preventDefault(); acPick(i); };
    p.appendChild(d);
  });
  try{
    const pos=editor.getDoc().getCursor();
    const co=editor.cursorCoords(pos,"page");
    const w=Math.min(340,window.innerWidth-16);
    const h=Math.min(320,items.length*36+12);
    let left=Math.min(co.left,window.innerWidth-w-8);
    let top=co.bottom+4;
    if(top+h>window.innerHeight) top=Math.max(8,co.top-h-4);
    p.style.left=Math.max(8,left)+"px"; p.style.top=top+"px"; p.style.width=w+"px";
  }catch(e){}
  p.hidden=false;
}
function acHide(){ try{ const p=$("#acPopup"); if(p) p.hidden=true; }catch(e){} acState=null; }
function acMove(d){
  if(!acState) return;
  acState.active=(acState.active+d+acState.items.length)%acState.items.length;
  const kids=acPopup().children;
  for(let i=0;i<kids.length;i++) kids[i].classList.toggle("active",i===acState.active);
  try{ kids[acState.active].scrollIntoView({block:"nearest"}); }catch(e){}
}
function acPick(i){
  const st=acState; if(!st||!editor) return;
  const it=st.items[i==null?st.active:i];
  acHide();
  if(!it) return;
  try{
    const doc=editor.getDoc();
    const from=doc.posFromIndex(st.start), to=doc.posFromIndex(st.end);
    let ins,place;
    if(st.kind==="env"){ ins=it; place=st.start+it.length; }
    else{ ins=it.ins; const bi=ins.indexOf("{"); place=st.start+(bi>=0?bi+1:ins.length); }
    doc.replaceRange(ins,from,to);
    doc.setCursor(doc.posFromIndex(place));
    editor.focus();
  }catch(e){}
}
// POPUP TRIGGER: runs after every edit. If the line ends with backslash plus letters it shows
// matching commands; after begin plus letters it shows environments; otherwise it hides.
// HOW TO MODIFY: to trigger on a new pattern, add one more match block here.
function acCheck(){
  // re-run on every edit: show/filter while typing \cmd or \begin{env, hide otherwise
  if(!editor){ acHide(); return; }
  try{
    const doc=editor.getDoc(), cur=doc.getCursor();
    const line=doc.getLine(cur.line).slice(0,cur.ch);
    let m=line.match(/\\(begin|end)\{([A-Za-z*]*)$/);
    if(m){
      const items=acItems("env",m[2]);
      if(!items.length){ acHide(); return; }
      acShow(items,"env",doc.indexFromPos({line:cur.line,ch:cur.ch-m[2].length}),doc.indexFromPos(cur));
      return;
    }
    m=line.match(/\\([A-Za-z*]{1,})$/);
    if(m){
      const items=acItems("cmd",m[1]);
      if(!items.length){ acHide(); return; }
      // replace from the backslash itself (cur.ch-1-len), not just the letters
      acShow(items,"cmd",doc.indexFromPos({line:cur.line,ch:cur.ch-m[1].length-1}),doc.indexFromPos(cur));
      return;
    }
    acHide();
  }catch(e){ acHide(); }
}
// POPUP KEYS: capture-phase listener so arrows, Enter, Tab, and Esc reach the popup before the
// editor eats them. Tab is prevented from tabbing away while the popup is open.
function acKeys(){
  const wrap=editor?editor.getWrapperElement():$("#texInput");
  (wrap||document).addEventListener("keydown",(e)=>{
    if(!acState) return;
    if(e.key==="ArrowDown"){ e.preventDefault(); e.stopPropagation(); acMove(1); }
    else if(e.key==="ArrowUp"){ e.preventDefault(); e.stopPropagation(); acMove(-1); }
    else if(e.key==="Enter"||e.key==="Tab"){ e.preventDefault(); e.stopPropagation(); acPick(); }
    else if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); acHide(); }
  },true);
}

// SPELLCHECK OVERVIEW: 100 percent local. Masks code, math, comments, labels, and file names, checks
// only real words against words-en.txt plus built-in tech words plus your own list, underlines at
// most 400 marks for speed. Toggle with the Spell checkbox.
// ---------- offline spellcheck (local dictionary, zero network) ----------
// Text words only: LaTeX commands, math, comments, labels/keys/filenames are
// masked out before checking. Misspellings get red wavy underlines in the
// editor + a word list in Logs with one-click "add to my dictionary".
const SPELL_KEY="texforge.spell", DICT_KEY="texforge.dict";
let spellOn=true, dictSet=null, dictLoading=null, spellMarkers=[], spellTimer=null;
const spellState={loaded:false,words:[],checked:false,source:"none"};
const customSet=new Set(["latex","tex","bibtex","arxiv","overleaf","github","gitlab","api","apis","url","urls","uri","doi",
"http","https","www","com","org","edu","gov","net","io","pdf","jpeg","jpg","png","svg","gif","webp",
"wifi","bluetooth","smartphone","smartphones","app","apps","backend","frontend","codebase","docs","dev",
"dataset","datasets","preprint","preprints","copilot","chatbot","chatbots","prompt","prompts","token","tokens",
"epoch","epochs","minibatch","softmax","relu","sigmoid","cnn","rnn","lstm","gru","gan","gpt","bert",
"transformer","embeddings","qubit","qubits","eigenvalue","eigenvalues","eigenvector","eigenvectors",
"gaussian","bayesian","markov","fourier","euclidean","lemma","lemmas","corollary","hyperparameter","hyperparameters",
"regularization","finetune","checkpoint","checkpoints","dataloader","gpu","cpu","tpu","ram","ssd","usb",
"json","xml","yaml","csv","markdown","readme","changelog","vscode","jupyter","numpy","pandas","sklearn",
"pytorch","tensorflow","keras","conda","pip","docker","kubernetes","workflow","macro","macros","preamble","preambles",
"cm","mm","km","ml","kg","ms","ns","ps","px","dpi","fig","figs","eqn","eqns","tab","tabs","sec","secs","chap",
"approx","etc","viz","crossentropy","multiclass","multilabel","subfigure","subfig","linewidth","textwidth",
"behaviour","behaviours","colour","colours","centre","centres","organise","organised","recognise","favourite","labour","travelled","cancelled","modelling",
"typo","typos","spellcheck","deployed","scalable","robustness","generalization","generalisation","visualize","visualise","normalize","normalise","summarize","summarise"]);
const CONTRA_NOS=new Set(["cant","dont","doesnt","didnt","isnt","arent","wasnt","werent","hasnt","havent","hadnt",
"wouldnt","couldnt","shouldnt","mustnt","neednt","darent","wont","shant","aint","mightnt","oughtnt"]);
try{
  spellOn=localStorage.getItem(SPELL_KEY)!=="0";
  const arr=JSON.parse(localStorage.getItem(DICT_KEY)||"[]");
  if(Array.isArray(arr)) arr.forEach(w=>{ if(typeof w==="string"&&/^[a-z][a-z'-]*$/.test(w)) customSet.add(w); });
}catch(e){}
const SPELL_SKIP_ARGS=new Set(["label","ref","pageref","eqref","cite","citep","citet","citeauthor","citeyear",
"includegraphics","input","include","usepackage","RequirePackage","documentclass","begin","end",
"bibliography","bibliographystyle","newcommand","renewcommand","newenvironment","DeclareMathOperator",
"setlength","setcounter","addtolength","addtocounter","hypersetup","pagestyle","thispagestyle","verbatim"]);
const SPELL_FIRSTONLY=new Set(["href"]);
// MASKING: rewrites one line to spaces wherever text must NOT be spellchecked: comments, dollar
// math and display math spans, commands and their file or label arguments. Returns same-length text
// so column positions stay exact. HOW TO MODIFY: to skip a new command argument, add it to
// the skip set further below.
function maskLine(line,st){
  // returns checkable text (same length): code/math/comments replaced by spaces
  let s=line;
  let ci=-1;
  for(let i=0;i<s.length;i++){ if(s[i]==="%"&&(i===0||s[i-1]!=="\\")){ ci=i; break; } }
  if(ci>=0) s=s.slice(0,ci);
  const blank=n=>" ".repeat(Math.max(0,n));
  if(st.dollars){ const e=s.indexOf("$$"); if(e<0) return {text:blank(line.length),st}; s=blank(e+2)+s.slice(e+2); st.dollars=false; }
  if(st.bracket){ const e=s.indexOf("\\]"); if(e<0) return {text:blank(line.length),st}; s=blank(e+2)+s.slice(e+2); st.bracket=false; }
  s=s.replace(/\$\$[\s\S]*?\$\$/g,m=>blank(m.length));
  if(s.includes("$$")){ const i=s.indexOf("$$"); s=s.slice(0,i)+blank(s.length-i); st.dollars=true; }
  s=s.replace(/\\\([\s\S]*?\\\)/g,m=>blank(m.length));
  s=s.replace(/\\\[[\s\S]*?\\\]/g,m=>blank(m.length));
  const bi=s.indexOf("\\["); if(bi>=0){ s=s.slice(0,bi)+blank(s.length-bi); st.bracket=true; }
  s=s.replace(/\\\$|\$[^$\n]*?\$/g,m=>blank(m.length));
  let out="",i=0;
  const isCmd=c=>/[a-zA-Z@]/.test(c);
  const skipGroup=(pos)=>{
    if(s[pos]!=="{") return 0;
    let d=0,k=pos;
    while(k<s.length){ if(s[k]==="{")d++; if(s[k]==="}"){d--; if(!d)break;} k++; }
    return Math.min(k,s.length-1)-pos+1;
  };
  while(i<s.length){
    const ch=s[i];
    if(ch==="\\"&&i+1<s.length){
      const nx=s[i+1];
      if(isCmd(nx)){
        let j=i+1; while(j<s.length&&isCmd(s[j])) j++;
        const name=s.slice(i+1,j);
        out+=blank(j-i); i=j;
        if(s[i]==="["){ const k=s.indexOf("]",i); if(k>0){ out+=blank(k-i+1); i=k+1; } }
        if(s[i]==="{"&&(SPELL_SKIP_ARGS.has(name)||SPELL_FIRSTONLY.has(name))){
          const n=skipGroup(i); out+=blank(n); i+=n;
          if(SPELL_SKIP_ARGS.has(name)) while(s[i]==="{"){ const n2=skipGroup(i); out+=blank(n2); i+=n2; }
        }
        continue;
      }
      out+=blank(2); i+=2; continue;
    }
    out+=ch; i++;
  }
  return {text:out.replace(/[{}[\]$&^_#~`"]/g," "),st};
}
function spellLineWords(text){
  const res=[],re=/[A-Za-z]+(?:'[A-Za-z]+)?/g;
  let m;
  while((m=re.exec(text))){
    const w=m[0],idx=m.index;
    if(w.length<3) continue;
    if(/^[A-Z]+$/.test(w)) continue;
    if(/[A-Z]/.test(w.slice(1))) continue;
    // skip words glued to ./@: (filenames, urls, keys) — but a word at the
    // start of the line has no previous char and must still be checked
    // ("./@:".includes("") is always true, so guard idx first).
    if(idx>0&&"./@:".includes(text[idx-1]||"")) continue;
    res.push({w:w.toLowerCase(),i:idx,len:w.length});
  }
  return res;
}
function spellOk(w){
  if((dictSet&&dictSet.has(w))||customSet.has(w)) return true;
  if(w.endsWith("'s")){ const b=w.slice(0,-2); if((dictSet&&dictSet.has(b))||customSet.has(b)) return true; }
  if(w.includes("'")&&CONTRA_NOS.has(w.replace("'",""))) return true;
  return false;
}
// DICTIONARY LOAD: fetches src words-en.txt once, fails soft to false offline so the app keeps
// working with a go-online-once hint. Called at boot and on first spell pass.
function loadDict(){
  if(dictSet||dictLoading) return dictLoading||Promise.resolve(!!dictSet);
  dictLoading=(async()=>{
    try{
      const r=await fetch("src/words-en.txt");
      if(!r.ok) throw new Error("dict "+r.status);
      const t=await r.text();
      const s=new Set();
      t.split("\n").forEach(w=>{ w=w.trim().toLowerCase(); if(w&&/^[a-z][a-z'-]*$/.test(w)) s.add(w); });
      dictSet=s; spellState.loaded=true; spellState.source="fetch";
      scheduleSpell();
      return true;
    }catch(e){
      // Local-file fallback: fetch() is blocked on file://, so use the embedded
      // copy shipped in src/dict.js (loaded via <script>, which file:// allows).
      try{
        if(window.__boronDict&&window.__boronDict.length>1000){
          const s=new Set();
          window.__boronDict.split("\n").forEach(w=>{ w=w.trim().toLowerCase(); if(w&&/^[a-z][a-z'-]*$/.test(w)) s.add(w); });
          if(s.size>1000){ dictSet=s; spellState.loaded=true; spellState.source="embedded"; scheduleSpell(); return true; }
        }
      }catch(e2){}
      spellState.loaded=false; spellState.source="none"; return false;
    }
  })();
  return dictLoading;
}
function clearSpell(){ try{ spellMarkers.forEach(m=>{ try{m.clear();}catch(e){} }); }catch(e){} spellMarkers=[]; }
function scheduleSpell(){ clearTimeout(spellTimer); spellTimer=setTimeout(()=>{ try{ runSpellPass(); }catch(e){} },900); }
// SPELL PASS: clears old underlines, collects unique unknown words, marks up to 400 in the editor,
// stores the word list for the Logs tab. Debounced via scheduleSpell. HOW TO MODIFY: to allow
// digits or short words, edit spellLineWords.
function runSpellPass(){
  clearSpell();
  spellState.words=[]; spellState.checked=true;
  if(!spellOn||!editor){ updateSpellLine(); return; }
  if(!dictSet){ updateSpellLine(); loadDict(); return; }
  const lines=getCode().split("\n");
  const st={dollars:false,bracket:false};
  const seen=new Set(),bad=[];
  let count=0;
  for(let li=0;li<lines.length&&count<400;li++){
    const r=maskLine(lines[li].replace(/[’‘]/g,"'"),st);
    for(const t of spellLineWords(r.text)){
      if(spellOk(t.w)) continue;
      if(!seen.has(t.w)){ seen.add(t.w); bad.push(t.w); }
      try{
        spellMarkers.push(editor.getDoc().markText({line:li,ch:t.i},{line:li,ch:t.i+t.len},{className:"spell-err"}));
        count++;
      }catch(e){}
      if(count>=400) break;
    }
  }
  spellState.words=bad;
  updateSpellLine();
}
function updateSpellLine(){
  const box=$("#spellLine"); if(!box) return;
  if(!spellOn){ box.innerHTML=`<div style="color:var(--muted)">Spelling: off (tick Spell in the editor bar to enable).</div>`; return; }
  if(!dictSet){ try{ if(location.protocol==="file:"){ box.innerHTML=`<div style="color:var(--muted)">Spelling: dictionary failed to load (check <code>src/dict.js</code> sits next to <code>src/app.js</code>).</div>`; return; } }catch(e){} box.innerHTML=`<div style="color:var(--muted)">Spelling: dictionary not loaded yet — go online once to cache it.</div>`; return; }
  if(!spellState.words.length){ box.innerHTML=`<div class="ok">✓ Spelling looks clean (offline dictionary; code & math skipped).</div>`; return; }
  const list=spellState.words.slice(0,15).map(w=>`<button class="chip" data-addword="${escapeHtml(w)}" title="Add to my dictionary">${escapeHtml(w)} [+]</button>`).join(" ");
  const more=spellState.words.length>15?` <span style="color:var(--muted)">+${spellState.words.length-15} more underlined in the editor</span>`:"";
  box.innerHTML=`<div><span class="warn">⚠ ${spellState.words.length} possible typo(s):</span> ${list}${more}</div>`;
}
// MY WORDS: lowercases and validates a word, adds it to memory plus localStorage, re-runs the
// pass. Wired to the plus buttons in the Logs tab.
function addDictWord(w){
  w=String(w||"").toLowerCase().trim();
  if(!w||!/^[a-z][a-z'-]*$/.test(w)) return;
  customSet.add(w);
  try{
    const arr=JSON.parse(localStorage.getItem(DICT_KEY)||"[]");
    if(Array.isArray(arr)&&!arr.includes(w)){ arr.push(w); localStorage.setItem(DICT_KEY,JSON.stringify(arr)); }
  }catch(e){}
  toast("Added “"+w+"” to your dictionary");
  try{ runSpellPass(); }catch(e){}
}

// AI CHAT OVERVIEW: privacy mode and offline are checked FIRST, then the plugin. Answers stream
// into a chat bubble, LaTeX fences get an Insert-code button. Every request, success, and failure
// is logged as AI with no prompts stored. HOW TO MODIFY: to add a mode, extend the task builder
// in askAI and add a chip in index.html.
// ---------- AI ----------
// CHAT BUBBLES: user text goes in safe as plain text, bot text renders light markdown. An optional
// code string adds Insert-code and Copy buttons. HOW TO MODIFY: never put raw HTML here, use renderBot.
function aiAdd(role, text, codeToInsert){
  const box=$("#aiMsgs");
  const d=document.createElement("div");
  d.className="msg "+(role==="user"?"user":"bot");
  if(role==="user"){ d.textContent=text; }
  else {
    d.innerHTML=renderBot(text);
    if(codeToInsert){
      const row=document.createElement("div");
      row.style.marginTop="8px"; row.style.display="flex"; row.style.gap="6px";
      const b1=document.createElement("button"); b1.className="btn small primary"; b1.textContent="Insert code";
      b1.onclick=()=>{ insertAtCursor("\n"+codeToInsert+"\n"); compileNow(); toast("AI code inserted"); };
      const b2=document.createElement("button"); b2.className="btn small"; b2.textContent="Copy";
      b2.onclick=()=>{ navigator.clipboard&&navigator.clipboard.writeText(codeToInsert); toast("Copied"); };
      row.appendChild(b1); row.appendChild(b2); d.appendChild(row);
    }
  }
  box.appendChild(d); box.scrollTop=box.scrollHeight;
  return d;
}
// BOT MARKDOWN: escapes everything, then restores fenced code blocks and inline
// code, and renders a small safe markdown subset (headings, bold, italic, lists,
// quotes, links). Fences are stashed FIRST so **, bullets and links inside TeX
// can never mangle it. extractLatex below pulls the first fenced block for the
// Insert button.
function renderBot(t){
  // rich light markdown: code fences + inline code stashed before escaping,
  // so markdown passes never touch TeX contents.
  let src=String(t==null?"":t);
  const codes=[];
  const stashPre=function(c){
    const h=`<pre style="background:#021014;color:#a5f3fc;padding:10px;border-radius:10px;overflow:auto"><code>${escapeHtml(c).replace(/\n/g,"<br>")}</code></pre>`;
    codes.push(h);
    return "\u0000BOTCODE"+(codes.length-1)+"\u0000";
  };
  src=src.replace(/```latex\n?([\s\S]*?)```/g,function(m,c){ return stashPre(c); });
  src=src.replace(/```([\s\S]*?)```/g,function(m,c){ return stashPre(c.replace(/^\n/,"")); });
  const inlines=[];
  src=src.replace(/`([^`\n]+)`/g,function(m,c){
    inlines.push(`<code>${escapeHtml(c)}</code>`);
    return "\u0000BOTINLINE"+(inlines.length-1)+"\u0000";
  });
  let h=escapeHtml(src);
  // links [text](https://…) — only http/https/mailto survive, anything else
  // degrades to its text (javascript: can never execute: everything is escaped).
  h=h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,function(m,txt,url){
    const u=String(url||"").trim();
    if(/^(https?:|mailto:)/i.test(u)) return `<a href="`+u+`" target="_blank" rel="noopener">`+txt+`</a>`;
    return txt;
  });
  // bold **x** first, then single-star *x* (never __x__ — _ is a TeX subscript).
  h=h.replace(/\*\*([^*]+)\*\*/g,"<b>$1</b>");
  h=h.replace(/(^|[^*])\*([^*\n]+)\*/g,"$1<i>$2</i>");
  // block layout, line by line: headings, quotes, lists, rules, paragraphs.
  // (">" arrives escaped as "&gt;", so quotes are matched on that form.)
  const lines=h.split("\n");
  let out="", ul=[], ol=[];
  const flushLists=function(){
    if(ul.length){ out+=`<ul class="bot-ul">`+ul.map(function(li){ return `<li>`+li+`</li>`; }).join("")+`</ul>`; ul=[]; }
    if(ol.length){ out+=`<ol class="bot-ol">`+ol.map(function(li){ return `<li>`+li+`</li>`; }).join("")+`</ol>`; ol=[]; }
  };
  for(let li=0;li<lines.length;li++){
    const line=lines[li], trim=line.trim();
    let m=null;
    if((m=/^(#{1,4})\s+(.*)$/.exec(trim))){
      flushLists();
      out+=`<div class="bot-h">`+(m[2]||"")+`</div>`;
    } else if((m=/^&gt;\s?(.*)$/.exec(trim))){
      flushLists();
      out+=`<div class="bot-quote">`+(m[1]||"")+`</div>`;
    } else if((m=/^(?:-|\*|•)\s+(.*)$/.exec(trim))){
      ol.length&&flushLists();
      ul.push(m[1]||"");
    } else if((m=/^\d+[.)]\s+(.*)$/.exec(trim))){
      ul.length&&flushLists();
      ol.push(m[1]||"");
    } else if(/^(---|___|\*\*\*)$/.test(trim)){
      flushLists();
      out+=`<hr style="border:0;border-top:1px solid var(--border);margin:8px 0">`;
    } else {
      flushLists();
      out+=line+`<br>`;
    }
  }
  flushLists();
  out=out.replace(/\u0000BOTINLINE(\d+)\u0000/g,function(m,i){ return inlines[+i]||""; });
  out=out.replace(/\u0000BOTCODE(\d+)\u0000/g,function(m,i){ return codes[+i]||""; });
  return out;
}
function extractLatex(t){
  const m=t.match(/```(?:latex)?\n?([\s\S]*?)```/);
  return m? m[1].trim() : null;
}
// DIRECT WEB AI: free no-key web APIs used ONLY when the built-in AI engine is
// missing (e.g. the downloaded zip opened by double-click outside the hosted page).
// The built-in engine is always tried FIRST, so on the hosted page nothing changes. Privacy and
// offline gates still apply at every caller; failures become friendly bubbles.
// CUSTOM AI KEY (standalone): an optional OpenAI-compatible endpoint + key + model,
// stored ONLY in this browser's localStorage, never uploaded anywhere (telemetry and
// logs carry the provider NAME at most). When both endpoint and key are set, directText
// below uses them INSTEAD of the free service, so errors surface instead of silently
// falling back — a mistyped key must be visible, and Test connection diagnoses it.
// Images always use the free image service. Privacy mode still disables everything.
// HOW TO MODIFY: to support another auth scheme, edit customText only.
function getCustomAI(){
  try{
    const o=JSON.parse(localStorage.getItem(AI_CUSTOM_KEY)||"null");
    if(o&&typeof o==="object") return {endpoint:String(o.endpoint||"").replace(/\/+$/,""),key:String(o.key||""),model:String(o.model||"")};
  }catch(e){}
  return {endpoint:"",key:"",model:""};
}
function customChatUrl(ep){ return String(ep||"").replace(/\/+$/,"")+"/chat/completions"; }
// PROMPT SPLIT: every instruction we build is "system paragraph\n\ntask body".
// Splitting them lets OpenAI-compatible endpoints (custom key + free-lane POST)
// use proper system/user roles, which answers noticeably better than one blob.
// GET-only lanes (free service URL, local proxy) still send the joined text.
function splitInstruction(instr){
  const s=String(instr||"");
  const i=s.indexOf("\n\n");
  if(i<0) return {system:"",user:s};
  return {system:s.slice(0,i),user:s.slice(i+2)};
}
function chatMessages(instr){
  const p=splitInstruction(instr);
  if(p.system) return [{role:"system",content:p.system},{role:"user",content:p.user}];
  return [{role:"user",content:p.user}];
}
async function customText(prompt){
  const c=getCustomAI();
  if(!c.endpoint||!c.key) throw new Error("No custom AI key saved — add one in AI settings, or leave it empty for the free service.");
  if(privacyMode) throw new Error("Privacy mode is on — AI is disabled.");
  if(!navigator.onLine) throw new Error("AI needs internet — you're offline.");
  const ctrl=new AbortController();
  const timer=setTimeout(function(){ try{ctrl.abort();}catch(e){} },120000);
  try{
    const r=await fetch(customChatUrl(c.endpoint),{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+c.key},body:JSON.stringify({model:c.model||"gpt-4o-mini",messages:chatMessages(String(prompt))}),signal:ctrl.signal});
    if(!r.ok){ let t=""; try{ t=await r.text(); }catch(e){} throw new Error("Custom AI answered "+r.status+" — "+((t||"").slice(0,140)||"check endpoint, key and model")); }
    let j=null;
    try{ j=await r.json(); }catch(e){ throw new Error("Custom AI gave a non-JSON answer — is the endpoint OpenAI-compatible?"); }
    const t=j&&j.choices&&j.choices[0]&&j.choices[0].message?String(j.choices[0].message.content||""):"";
    if(!t.trim()) throw new Error("Custom AI returned empty text — try another model name");
    return t;
  }catch(e){
    if(e&&e.name==="AbortError") throw new Error("Custom AI timed out (120s) — check the endpoint URL");
    throw e;
  }finally{ clearTimeout(timer); }
}
// AI PROVIDER NAME (for the settings label + telemetry only — never the key itself).
function aiProviderName(){
  let plug=false; try{ plug=!!(window.root&&(root.generateText||root.generateImage)); }catch(e){}
  let custom=false; try{ const c=getCustomAI(); custom=!!(c.endpoint&&c.key); }catch(e){}
  if(plug) return custom?"Built-in AI + custom key":"Built-in AI";
  return custom?"custom key":"free service";
}
// CONNECTION TEST: pings the chat + image lanes with short timeouts and reports
// per-service status in AI settings and the session log. Never throws, never sends
// the key anywhere except the user's own endpoint. On the hosted page it just
// confirms the built-in plugin lane (no network used).
async function testAIConnection(){
  const set=function(t){ try{ const el=$("#aiConnStatus"); if(el) el.textContent=t; }catch(e){} };
  if(privacyMode){ set("🔒 Privacy mode is ON — turn it off to test."); return {ok:false,chat:"privacy",image:"privacy"}; }
  if(!navigator.onLine){ set("⚠ Offline — reconnect, then test again."); return {ok:false,chat:"offline",image:"offline"}; }
  let plug=false; try{ plug=!!(window.root&&(root.generateText||root.generateImage)); }catch(e){}
  set("Testing…");
  let proxied=false;
  try{ proxied=await ensureProxy(); }catch(e){ proxied=false; }
  let chat="?", chatMsg="", img="?", imgMsg="";
  try{
    if(plug){ chat="✓"; chatMsg="built-in AI"; }
    else{
      const c=getCustomAI();
      if(c.endpoint&&c.key){ await customText("Reply with exactly: ok"); chat="✓"; chatMsg="custom key"; }
      else{
        const ctrl=new AbortController();
        const to=setTimeout(function(){ try{ctrl.abort();}catch(e){} },25000);
        try{
          const r=proxied
            ?await fetch("/__borontex_ai?q="+encodeURIComponent("Reply with exactly: ok"),{signal:ctrl.signal})
            :await fetch("https://text.pollinations.ai/"+encodeURIComponent("Reply with exactly: ok")+"?model=openai&private=true",{referrerPolicy:"no-referrer",signal:ctrl.signal});
          const t=await r.text();
          if(r.ok&&freeTextUsable(t)){ chat="✓"; chatMsg="free service"; }
          else if(r.ok){ chat="✗"; chatMsg="free service out of budget — retry later or add your own key"; }
          else { chat="✗"; chatMsg="free service answered "+r.status; }
        }finally{ clearTimeout(to); }
      }
    }
  }catch(e){ chat="✗"; chatMsg=(e&&(e.message||e))||"failed"; }
  try{
    if(plug){ img="✓"; imgMsg="built-in AI"; }
    else{
      const ctrl2=new AbortController();
      const to2=setTimeout(function(){ try{ctrl2.abort();}catch(e){} },60000);
      try{
        const r2=proxied
          ?await fetch("/__borontex_img?prompt="+encodeURIComponent("a red circle")+"&w=64&h=64",{signal:ctrl2.signal})
          :await fetch("https://image.pollinations.ai/prompt/"+encodeURIComponent("a red circle")+"?width=64&height=64&nologo=true&private=true",{referrerPolicy:"no-referrer",signal:ctrl2.signal});
        if(r2.ok){
          const b=await r2.blob();
          if(/^image\//.test(b.type||"")){ img="✓"; imgMsg="free service"; }
          else { img="✗"; imgMsg="no image returned"; }
        }
        else { img="✗"; imgMsg="answered "+r2.status; }
      }finally{ clearTimeout(to2); }
    }
  }catch(e){ img="✗"; imgMsg=(e&&(e.message||e))||"failed"; }
  const line="Chat "+chat+" "+chatMsg+" · Images "+img+" "+imgMsg;
  set(line+((chat==="✓"&&img==="✓")?" — ready":" — if ✗, allow *.pollinations.ai in your adblocker/VPN and retry, or add your own key above")+(proxied?" (via local proxy)":""));
  try{ logEvent("ai","Connection test"+(proxied?" via local proxy":" direct")+": "+line); }catch(e){}
  return {ok:chat==="✓"&&img==="✓",chat:chatMsg,image:imgMsg};
}
// AI SETTINGS UI: fills the drawer fields from storage, paints the provider label +
// engine note, wires Save/Clear/Test. All guarded so a missing panel can never break boot.
function refreshAISettingsUI(){
  try{
    const p=$("#aiProviderEl"); if(p) p.textContent=aiProviderName();
    let plug=false; try{ plug=!!(window.root&&(root.generateText||root.generateImage)); }catch(e){}
    const n=$("#aiEngineNoteEl");
    if(n) n.textContent=plug
      ?"Built-in AI is ready — chat and images just work. No setup needed; a custom key below is optional."
      :"Standalone page — chat and images use the free web service (needs internet, no key needed). Add your own key below for a private lane.";
    const c=getCustomAI();
    if($("#aiEndpointInput")&&document.activeElement!==$("#aiEndpointInput")) $("#aiEndpointInput").value=c.endpoint;
    if($("#aiKeyInput")&&document.activeElement!==$("#aiKeyInput")) $("#aiKeyInput").value=c.key;
    if($("#aiModelInput")&&document.activeElement!==$("#aiModelInput")) $("#aiModelInput").value=c.model||"gpt-4o-mini";
  }catch(e){}
}
function initAISettings(){
  try{
    if($("#aiSaveKeyBtn")) $("#aiSaveKeyBtn").onclick=function(){
      const v={endpoint:(($("#aiEndpointInput")||{}).value||"").trim().replace(/\/+$/,""),key:(($("#aiKeyInput")||{}).value||"").trim(),model:(($("#aiModelInput")||{}).value||"").trim()||"gpt-4o-mini"};
      try{ localStorage.setItem(AI_CUSTOM_KEY,JSON.stringify(v)); }catch(e){ toast("Could not save — browser storage is blocked"); return; }
      refreshAISettingsUI();
      toast(v.key?"Custom AI key saved (this browser only)":"Settings saved");
      try{ logEvent("ai","Custom AI settings saved (key "+(v.key?"set":"empty")+")"); }catch(e){}
    };
    if($("#aiClearKeyBtn")) $("#aiClearKeyBtn").onclick=function(){
      try{ localStorage.removeItem(AI_CUSTOM_KEY); }catch(e){}
      try{ if($("#aiEndpointInput")) $("#aiEndpointInput").value=""; }catch(e){}
      try{ if($("#aiKeyInput")) $("#aiKeyInput").value=""; }catch(e){}
      try{ if($("#aiModelInput")) $("#aiModelInput").value=""; }catch(e){}
      try{ const s=$("#aiConnStatus"); if(s) s.textContent="Not tested yet."; }catch(e){}
      refreshAISettingsUI(); toast("Custom AI cleared — back on the free service");
    };
    if($("#aiTestBtn")) $("#aiTestBtn").onclick=function(){ testAIConnection(); };
    // explicit way back: the Done button collapses settings, focuses the prompt.
    if($("#aiSettingsDoneBtn")) $("#aiSettingsDoneBtn").onclick=function(){
      try{ $("#aiSettings").open=false; }catch(e){}
      try{ $("#aiInput").focus(); }catch(e){}
      try{ const m=$("#aiMsgs"); if(m) m.scrollTop=m.scrollHeight; }catch(e){}
    };
    // closing the drawer by its summary also returns focus to the prompt.
    try{
      const d=$("#aiSettings");
      if(d&&!d.__boronToggle){
        d.__boronToggle=true;
        d.addEventListener("toggle",function(){
          try{ if(!d.open&&$("#aiInput")) $("#aiInput").focus({preventScroll:true}); }catch(e){}
        });
      }
    }catch(e){}
    refreshAISettingsUI();
  }catch(e){}
}
// FREE-SERVICE ERRORS: maps HTTP failures to actionable text. A 403 from the free
// lane is its bot check throttling this network — retryable, and sidesteppable
// with your own key in AI settings. HOW TO MODIFY: copy stays in one place so the
// bubble, the session log and Test connection always agree.
function freeTextErr(status, body){
  const b=String(body||"").slice(0,160);
  if(status===403) return "Free AI is throttling this network right now (bot check) — wait a minute and retry, or add your own key in AI settings";
  if(status===429) return "Free AI is busy (429) — wait a moment and retry"+(b?" ("+b+")":"");
  if(status===414) return "Prompt too long for the free lane — shorten the request or add your own key in AI settings";
  return "AI service answered "+status+" — "+(b||"try again in a bit");
}
function freeImageErr(status, body){
  const b=String(body||"").slice(0,160);
  if(status===403) return "Free image service is throttling this network right now (bot check) — wait a minute and retry, or add your own key in AI settings (images still use the free lane)";
  return "Image service answered "+status+" — "+(b||"try again in a bit");
}
// LOCAL AI PROXY (localhost only): the free AI service sometimes answers browser
// requests carrying an http:// Origin with a bot-check 403, while the identical
// request WITHOUT an Origin header (file:// pages, or a server-side forwarder)
// goes through. serve.py forwards without an Origin header, so on localhost the
// app prefers these same-origin endpoints and falls back to direct fetch when the
// proxy is absent (plain file server) or misses. Never used on the hosted page
// or file:// — proxyAllowed gates on an http(s) localhost hostname.
function proxyAllowed(proto, host){
  try{
    const p=String(proto||"").toLowerCase();
    const h=String(host||"").toLowerCase();
    return (p==="http:"||p==="https:")&&(h==="localhost"||h==="127.0.0.1"||h==="[::1]");
  }catch(e){ return false; }
}
let proxyOk=null; // null = unprobed; true/false cached for the session
async function ensureProxy(){
  if(proxyOk!==null) return proxyOk;
  try{
    if(!proxyAllowed(location.protocol,location.hostname)){ proxyOk=false; return false; }
    const ctrl=new AbortController();
    const to=setTimeout(function(){ try{ctrl.abort();}catch(e){} },8000);
    const r=await fetch("/__borontex_ping?x="+Date.now(),{cache:"no-store",signal:ctrl.signal});
    clearTimeout(to);
    proxyOk=r.ok&&(await r.text()).trim()==="ok";
  }catch(e){ proxyOk=false; }
  return proxyOk;
}
function blobToDataUrl(blob){
  return new Promise(function(res,rej){
    const fr=new FileReader();
    fr.onload=function(){ res(String(fr.result||"")); };
    fr.onerror=function(){ rej(new Error("Image decode failed")); };
    fr.readAsDataURL(blob);
  });
}
// FREE-POOL GUARD: the free lane answers HTTP 200 with a billing notice when its
// shared pool is dry. That text must never reach the user as an "answer".
function freeTextUsable(t){
  return !!t && !!t.trim() && !/reached its budget|enter\.pollinations|raise the key budget/i.test(t);
}
// HOW TO MODIFY: to swap providers, change directText / directImageDataUrl only.
async function directText(prompt){
  if(privacyMode) throw new Error("Privacy mode is on — AI is disabled.");
  if(!navigator.onLine) throw new Error("AI needs internet — you're offline.");
  try{ const c=getCustomAI(); if(c.endpoint&&c.key) return await customText(prompt); }catch(e){
    if(e&&/No custom AI key saved/.test(e.message||"")){ /* not configured — use the free service */ }
    else throw e;
  }
  const ctrl=new AbortController();
  const timer=setTimeout(function(){ try{ctrl.abort();}catch(e){} },180000);
  const sleep=function(ms){ return new Promise(function(r){ setTimeout(r,ms); }); };
  const full=String(prompt);
  const getUrl="https://text.pollinations.ai/"+encodeURIComponent(full)+"?model=openai&private=true";
  const postOnce=async function(){
    let r=null;
    try{ r=await fetch("https://text.pollinations.ai/",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:chatMessages(full),model:"openai",private:true}),referrerPolicy:"no-referrer",signal:ctrl.signal}); }
    catch(e){ if(e&&e.name==="AbortError") throw new Error("AI timed out (120s) — try a shorter request"); throw new Error("Network hiccup — try again"); }
    if(r.ok){
      const t=await r.text();
      if(freeTextUsable(t)) return t;
      throw new Error(t&&t.trim()?"Free AI is out of budget right now — wait a bit and retry, or add your own key in AI settings":"AI service returned empty text — try again");
    }
    let body=""; try{ body=await r.text(); }catch(e){}
    throw new Error(freeTextErr(r.status,body));
  };
  try{
    if(await ensureProxy()){
      const pctrl=new AbortController();
      const pto=setTimeout(function(){ try{pctrl.abort();}catch(e){} },150000);
      try{
        const r=await fetch("/__borontex_ai?q="+encodeURIComponent(full),{signal:pctrl.signal});
        if(r.ok){
          const t=await r.text();
          if(freeTextUsable(t)){ try{ logEvent("ai","AI answered via local proxy"); }catch(e){} return t; }
          try{ logEvent("ai","Local proxy answered dry — trying direct"); }catch(e){}
        } else {
          try{ logEvent("ai","Local proxy missed ("+r.status+") — trying direct"); }catch(e){}
        }
      }catch(e){
        if(e&&e.name==="AbortError") throw new Error("AI timed out (120s) — try a shorter request");
        try{ logEvent("ai","Local proxy unreachable — trying direct"); }catch(ee){}
      }finally{ clearTimeout(pto); }
    }
    if(getUrl.length<=7500){
      let lastErr=null;
      for(let attempt=0; attempt<3; attempt++){
        let r=null;
        try{ r=await fetch(getUrl,{referrerPolicy:"no-referrer",signal:ctrl.signal}); }
        catch(e){
          if(e&&e.name==="AbortError") throw new Error("AI timed out (120s) — try a shorter request");
          lastErr="Network hiccup — try again";
        }
        if(r){
          if(r.ok){
            const t=await r.text();
            if(freeTextUsable(t)) return t;
            lastErr=t&&t.trim()?"Free AI is out of budget right now — wait a bit and retry, or add your own key in AI settings":"AI service returned empty text — try again";
            if(/out of budget/.test(lastErr)) break; // dry pool — skip the remaining GET retries, try POST once
          } else if(r.status===414){
            break; // too long for GET — the POST fallback below carries the full prompt
          } else {
            let body=""; try{ body=await r.text(); }catch(e){}
            lastErr=freeTextErr(r.status,body);
          }
        }
        if(attempt<2){
          let waitMs=8000;
          try{ const m=/Retry after (\d+)s/i.exec(lastErr||""); if(m) waitMs=Math.min(60000,parseInt(m[1],10)*1000+2000); }catch(e){}
          await sleep(waitMs);
        }
      }
    }
    // POST fallback: oversize prompts, GET-specific blocks, or a second chance after throttling.
    return await postOnce();
  }catch(e){
    if(e&&e.name==="AbortError") throw new Error("AI timed out — try a shorter request");
    throw e;
  }finally{ clearTimeout(timer); }
}
async function directImageDataUrl(prompt,w,h,seed,onRetry){
  if(privacyMode) throw new Error("Privacy mode is on — image generation is disabled.");
  if(!navigator.onLine) throw new Error("Image generation needs internet — you're offline.");
  const url="https://image.pollinations.ai/prompt/"+encodeURIComponent(String(prompt)).slice(0,1500)+"?width="+(w||512)+"&height="+(h||512)+((seed!=null&&isFinite(seed))?("&seed="+seed):"")+"&nologo=true&private=true&ref=borontex";
  const ctrl=new AbortController();
  const timer=setTimeout(function(){ try{ctrl.abort();}catch(e){} },180000);
  const sleep=function(ms){ return new Promise(function(r){ setTimeout(r,ms); }); };
  try{
    if(await ensureProxy()){
      const pctrl=new AbortController();
      const pto=setTimeout(function(){ try{pctrl.abort();}catch(e){} },170000);
      try{
        const pu="/__borontex_img?prompt="+encodeURIComponent(String(prompt)).slice(0,1500)+"&w="+(w||512)+"&h="+(h||512)+((seed!=null&&isFinite(seed))?("&seed="+seed):"");
        const r=await fetch(pu,{signal:pctrl.signal});
        if(r.ok){
          const blob=await r.blob();
          if(/^image\//.test(blob.type||"")){
            try{ logEvent("ai","AI image answered via local proxy"); }catch(e){}
            return await blobToDataUrl(blob);
          }
          try{ logEvent("ai","Local image proxy answered dry — trying direct"); }catch(e){}
        } else {
          try{ logEvent("ai","Local image proxy missed ("+r.status+") — trying direct"); }catch(e){}
        }
      }catch(e){
        if(e&&e.name==="AbortError") throw new Error("Image timed out — try again");
        try{ logEvent("ai","Local image proxy unreachable — trying direct"); }catch(ee){}
      }finally{ clearTimeout(pto); }
    }
    let lastErr=null;
    for(let attempt=0; attempt<5; attempt++){
      let r=null, body="";
      try{ r=await fetch(url,{referrerPolicy:"no-referrer",signal:ctrl.signal}); }
      catch(e){ if(e&&e.name==="AbortError") throw new Error("Image timed out — try again"); throw e; }
      if(r.ok){
        const blob=await r.blob();
        if(!/^image\//.test(blob.type||"")) throw new Error("Image service returned no usable image");
        return await blobToDataUrl(blob);
      }
      try{ body=await r.text(); }catch(e){}
      lastErr=freeImageErr(r.status,body);
      const m=/Retry after (\d+)s/i.exec(body);
      const waitMs=m?Math.min(60000,parseInt(m[1],10)*1000+2000):20000;
      if(attempt<4&&(r.status===402||r.status===403||r.status===429||r.status===503)){ try{ if(onRetry) onRetry(attempt+1,waitMs,r.status); }catch(e){} await sleep(waitMs); continue; }
      break;
    }
    throw new Error(lastErr||"Image service busy — wait a moment and retry");
  }catch(e){
    if(e&&e.name==="AbortError") throw new Error("Image timed out — try again");
    throw e;
  }finally{ clearTimeout(timer); }
}
// SMART WRAPPERS: built-in engine first, web service when it is
// absent (downloaded file). Same result shapes, so callers stay unchanged.
async function smartGenerateText(opts){
  let plugin=null;
  try{ plugin=(window.root&&root.generateText)?root.generateText:null; }catch(e){}
  if(plugin){ return await plugin(opts); }
  try{ logEvent("ai","AI via web service (standalone mode)"); }catch(e){}
  const text=await directText(opts&&opts.instruction);
  try{ if(opts&&opts.onChunk) opts.onChunk({fullTextSoFar:text,textChunk:text}); }catch(e){}
  return {text:text};
}
async function smartGenerateImage(opts){
  let plugin=null;
  try{ plugin=(window.root&&root.generateImage)?root.generateImage:null; }catch(e){}
  if(plugin){ return await plugin(opts); }
  try{ logEvent("ai","AI image via web service (standalone mode)"); }catch(e){}
  let w=512,h=512;
  try{ const m=/(\d+)x(\d+)/.exec((opts&&opts.resolution)||""); if(m){ w=Math.min(1024,parseInt(m[1],10)||512); h=Math.min(1024,parseInt(m[2],10)||512); } }catch(e){}
  const seed=(opts&&opts.seed!=null&&!isNaN(opts.seed))?opts.seed:Math.floor(Math.random()*1000000);
  const dataUrl=await directImageDataUrl((opts&&opts.prompt)||"",w,h,seed,function(n,waitMs,status){
    try{ const el=$("#imgStatus"); if(el) el.textContent="Free image service is busy ("+status+") — retrying in "+Math.round(waitMs/1000)+"s (try "+n+" of 5)…"; }catch(e){}
  });
  return {dataUrl:dataUrl};
}
// ASK AI: builds a prefixed instruction per mode (fix, explain, gen, complete, chat), streams the
// answer chunk by chunk, then attaches Insert-code when LaTeX is found. Network or service errors
// become a friendly bubble plus a session-log entry, never a crash.
async function askAI(userText, mode){
  // the settings drawer must never trap the user: any send/chip collapses it
  // first, so the answer is always visible and the prompt box stays in reach.
  try{ const d=$("#aiSettings"); if(d&&d.open) d.open=false; }catch(e){}
  if(privacyMode){ try{ logEvent("ai","AI request blocked — privacy mode is ON"); }catch(e){} privacyNotice(); return; }
  if(!navigator.onLine){ try{ logEvent("ai","AI request blocked — device is offline"); }catch(e){} toast("AI needs internet — you're offline"); aiAdd("bot","⚠ You are offline. Editing and PDF export still work. Reconnect to use the AI assistant."); return; }
  aiAdd("user", userText);
  const typing=document.createElement("div"); typing.className="msg bot"; typing.innerHTML=`<div class="typing"><i></i><i></i><i></i></div> Thinking…`;
  $("#aiMsgs").appendChild(typing); $("#aiMsgs").scrollTop=1e6;
  const code=getCode();
  const base="You are BoronTeX, an expert LaTeX assistant by Dining Philosophers. Answer in clear Markdown with short headings, bold key terms, and bullet lists where they help. When giving LaTeX, put each block in ```latex fences so it can be inserted with one click. Every snippet must compile under pdflatex with only standard packages (amsmath, amssymb, graphicx, hyperref, geometry, booktabs) — never invent package or command names; prefer a minimal working example over a long preamble.";
  let task="";
  if(mode==="fix") task=`TASK: Fix compile errors in this LaTeX.\n1. Number each error you find (quote the offending line).\n2. Then give the corrected full code in ONE \`\`\`latex block (or the minimal corrected patch when the document is long).\n3. End with 2-3 bullets: what changed and why.\nCODE:\n${code}\nUSER: ${userText}`;
  else if(mode==="explain") task=`TASK: Explain what this LaTeX code does, command by command, for a beginner (under ~250 words unless the code is large). Use short sections or bullets, inline commands in \`code\`, and close with one tiny example.\nCODE:\n${code.slice(0,6000)}\nUSER: ${userText}`;
  else if(mode==="gen") task=`TASK: Generate a complete compilable LaTeX document (\\documentclass … \\end{document}) for the request below, using only standard packages. Put the whole document in ONE \`\`\`latex block, then 3 short bullets for customizing it.\nREQUEST: ${userText}\nCurrent document for style (may be empty):\n${code.slice(0,2000)}`;
  else if(mode==="complete") task=`TASK: Continue/complete this LaTeX document sensibly (next section, equations, closing). Return ONLY the continuation in ONE \`\`\`latex block — do not repeat existing code — then one bullet saying where to paste it.\nCODE SO FAR:\n${code.slice(-5000)}\nUSER: ${userText}`;
  else task=`USER REQUEST:\n${userText}\nCURRENT CODE (may be empty):\n${code.slice(0,6000)}\nTASK: Help with the request. Keep it focused; give LaTeX in \`\`\`latex fences when relevant, with 2-4 bullets of explanation.`;
  const instruction=`${base}\n\n${task}`;
  let full="";
  const el=document.createElement("div"); el.className="msg bot";
  typing.replaceWith(el);
  try{ logEvent("ai","AI request sent (mode: "+mode+")"); }catch(e){}
  try{
    const res=await smartGenerateText({instruction, onChunk:(d)=>{ full=d.fullTextSoFar||full+d.textChunk; el.innerHTML=renderBot(full); $("#aiMsgs").scrollTop=1e6; }});
    full=String(res&&res.text?res.text:res);
    const codeOut=extractLatex(full);
    el.innerHTML=renderBot(full);
    if(codeOut){
      const row=document.createElement("div"); row.style.marginTop="8px"; row.style.display="flex"; row.style.gap="6px";
      const b1=document.createElement("button"); b1.className="btn small primary"; b1.textContent="Insert code";
      b1.onclick=()=>{ insertAtCursor("\n"+codeOut+"\n"); compileNow(); toast("AI code inserted"); };
      const b2=document.createElement("button"); b2.className="btn small"; b2.textContent="Copy";
      b2.onclick=()=>{ navigator.clipboard&&navigator.clipboard.writeText(codeOut); toast("Copied"); };
      row.appendChild(b1); row.appendChild(b2); el.appendChild(row);
    }
    aiHistory.push({role:"user",text:userText},{role:"bot",text:full});
    try{ logEvent("ai","AI response received ("+String(full).length+" chars)"); }catch(e){}
  }catch(e){
    let hint="";
    try{ if(!(window.root&&root.generateText)) hint="\n\nTip: open AI settings in this panel and press Test connection — or use the online version, where AI is built in."; }catch(_){}
    el.innerHTML=renderBot("⚠ AI error: "+(e.message||e)+hint);
    try{ logEvent("ai","AI request failed — "+(e&&(e.message||e))); }catch(_){}
  }
  $("#aiMsgs").scrollTop=1e6;
}

// ---------- boot ----------
// SIDE PANELS: builds symbol buttons and snippet rows from the data above. Math-only symbols auto
// wrap in dollars outside math mode and show a toast saying what landed where. HOW TO MODIFY: no
// code changes needed for new items, just extend SYMBOLS or SNIPPETS.
function buildSidePanels(){
  // symbols
  const sc=$("#symCtn");
  Object.keys(SYMBOLS).forEach(cat=>{
    const h=document.createElement("div");
    h.innerHTML=`<div style="padding:10px 10px 0;font-size:11px;font-weight:800;color:var(--muted);letter-spacing:.5px">${cat.toUpperCase()}</div>`;
    sc.appendChild(h);
    const g=document.createElement("div"); g.className="sym-grid"; g.style.paddingTop="4px";
    SYMBOLS[cat].forEach(([ch,cmd])=>{
      const b=document.createElement("div"); b.className="sym";
      b.innerHTML=`${ch}<small>${escapeHtml(cmd.slice(0,10))}</small>`;
      b.title=cmd;
      // Greek/Ops/Arrows (and \frac) only render in math mode — wrap in $…$
      // when the cursor isn't already in math, so the click visibly works.
      const mathOnly=(cat!=="Struct")||cmd==="\\frac{}{}";
      b.onclick=()=>{
        const moved=ensureCursorInBody();
        const ins=(mathOnly&&!cursorInMathMode())?`$${cmd}$`:cmd;
        insertAtCursor(ins); compileNow();
        toast(ins+" inserted"+(moved?" at the end (cursor was outside the document body)":""));
      };
      g.appendChild(b);
    });
    sc.appendChild(g);
  });
  // snippets
  const nc=$("#snipCtn");
  SNIPPETS.forEach(s=>{
    const d=document.createElement("div"); d.className="list-item";
    d.innerHTML=`<b>${escapeHtml(s.n)}</b><code>${escapeHtml(s.c.slice(0,60))}…</code>`;
    d.onclick=()=>{ const moved=ensureCursorInBody(); insertAtCursor(s.c); compileNow(); toast(s.n+" inserted"+(moved?" at the end (cursor was outside the document body)":"")); };
    nc.appendChild(d);
  });
}

// true when the editor cursor sits inside math ($…$, \(…\), \[…\], $$…$$ or a math env)
const MATH_ENVS=["equation","equation*","align","align*","gather","gather*","multline","multline*","math","displaymath","eqnarray","eqnarray*","split","cases"];
// MATH DETECT: true when the cursor sits inside dollars, escaped math, or a math environment by
// counting unclosed openers before the cursor. Used to decide the dollar wrapping above.
function cursorInMathMode(){
  try{
    const code=getCode();
    let off;
    if(editor){ try{ off=editor.getDoc().indexFromPos(editor.getDoc().getCursor()); }catch(e){ off=code.length; } }
    else{ try{ off=$("#texInput").selectionStart||0; }catch(e){ off=code.length; } }
    const before=code.slice(0,off).replace(/\\[$()\[\]]/g,"");
    const bal=(a,b)=>before.split(a).length-before.split(b).length;
    if(bal("\\(","\\)")>0||bal("\\[","\\]")>0) return true;
    if((before.split("$$").length-1)%2===1) return true;
    const noDbl=before.split("$$").join("");
    if((noDbl.split("$").length-1)%2===1) return true;
    for(const env of MATH_ENVS){ if(bal("\\begin{"+env+"}","\\end{"+env+"}")>0) return true; }
  }catch(e){}
  return false;
}

// EDITOR STARTUP: turns the textarea into CodeMirror with LaTeX mode, or keeps the plain textarea
// when offline on first load, wiring change events either way. applyZoom below scales preview text.
// HOW TO MODIFY: editor options like line numbers live in the fromTextArea call.
function initEditor(initial){
  const ta=$("#texInput");
  ta.value=initial;
  if(window.CodeMirror){
    try{
      editor=CodeMirror.fromTextArea(ta,{
        mode:"stex", theme: currentTheme==="light"?"default":"material-darker",
        lineNumbers:true, lineWrapping:true, matchBrackets:true, autoCloseBrackets:true,
        indentUnit:2, tabSize:2, viewportMargin:Infinity
      });
      editor.on("change", onCodeChanged);
      editor.on("change", ()=>{ acCheck(); scheduleSpell(); });
      editor.on("blur", ()=>acHide());
      editor.on("cursorActivity", ()=>updateCounts(editor.getValue()));
      return;
    }catch(e){ console.warn("codemirror fail",e); }
  }
  ta.addEventListener("input", ()=>{ onCodeChanged(); scheduleSpell(); });
}

function applyZoom(){
  $("#previewDoc").style.fontSize=(15.5*previewZoom/100)+"px";
  $("#zoomLbl").textContent=previewZoom+"%";
}

// ALL WIRING: every button, tab, checkbox, shortcut, and panel toggle is connected here, called once
// at boot. Tabs swap hidden panels, Ctrl S saves, Ctrl Enter compiles, Esc closes overlays, the
// status pill jumps to Logs. HOW TO MODIFY: new controls need an id in index.html plus one line here.
function bindUI(){
  $("#compileBtn").onclick=()=>{compileNow();toast("Compiled in "+lastCompileMs+" ms");};
  $("#autoChk").onchange=(e)=>{autoCompile=e.target.checked; if(autoCompile) compileNow();};
  $("#pdfBtn").onclick=exportPDF;
  $("#printBtn").onclick=()=>window.print();
  $("#htmlBtn").onclick=exportHTML;
  $("#texDownBtn").onclick=()=>downloadText(getCode(), texFileName(),"text/x-tex");
  $("#copyBtn").onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText(getCode());toast("LaTeX copied");};
  $("#newBtn").onclick=async()=>{ if(await askConfirm("Start a new document? Unsaved work is autosaved locally.")){ setCode(defaultDoc()); compileNow(); }};
  $("#openBtn").onclick=()=>$("#fileInput").click();
  $("#fileInput").onchange=(e)=>{
    const f=e.target.files[0]; if(!f) return;
    if(f.size>3*1024*1024){ toast("File too large — 3 MB max for Open"); e.target.value=""; return; }
    const r=new FileReader();
    r.onload=()=>{ try{ setCode(String(r.result)); $("#fileNameInput").value=f.name; compileNow(); saveLocal(true); toast("Opened "+f.name); }catch(err){ toast("Open failed: "+(err.message||err)); } };
    r.onerror=()=>toast("Could not read "+(f.name||"file"));
    try{ r.readAsText(f); }catch(err){ toast("Could not read "+(f.name||"file")); }
  };
  $("#saveBtn").onclick=()=>{
    // Save = browser autosave (offline-safe) + a named .tex download to the local drive
    saveLocal(true);
    try{ $("#saveStateEl").textContent="Saved "+new Date().toLocaleTimeString(); }catch(e){}
    downloadText(getCode(), texFileName(), "text/x-tex");
  };
  $("#templateSel").onchange=(e)=>{ if(e.target.value) loadTemplate(e.target.value); e.target.value=""; };
  $("#fontSel").onchange=(e)=>{
    const s=e.target.value;
    if(editor) editor.getWrapperElement().style.fontSize=s+"px";
    else $("#texInput").style.fontSize=s+"px";
  };
  $("#themeBtn").onclick=()=>{
    applyTheme(currentTheme==="dark"?"light":"dark");
  };
  $("#helpBtn").onclick=()=>{ $("#helpModal").hidden=false; };
  $("#closeHelpBtn").onclick=()=>{ $("#helpModal").hidden=true; };
  $("#helpModal").addEventListener("click",(e)=>{ if(e.target.id==="helpModal") e.target.hidden=true; });
  try{
    const cm=$("#confirmModal");
    if(cm) cm.addEventListener("click",(e)=>{ if(e.target&&e.target.id==="confirmModal") closeConfirm(false); });
    const co=$("#confirmOkBtn"); if(co) co.onclick=()=>closeConfirm(true);
    const cc=$("#confirmCancelBtn"); if(cc) cc.onclick=()=>closeConfirm(false);
  }catch(e){}
  $("#zoomInBtn").onclick=()=>{previewZoom=Math.min(160,previewZoom+10);applyZoom();};
  $("#zoomOutBtn").onclick=()=>{previewZoom=Math.max(60,previewZoom-10);applyZoom();};
  $("#clearBtn").onclick=async()=>{ if(await askConfirm("Clear editor?")){ setCode(""); compileNow(); }};
  // custom confirm modal wiring (replaces native dialogs everywhere — see askConfirm)
  // clicking the status pill jumps to the Logs tab (syntax + spelling report)
  try{
    const pill=$("#compileStateEl");
    pill.style.cursor="pointer"; pill.title="Show syntax + spelling report";
    pill.onclick=()=>{ const t=document.querySelector('.preview-tabs [data-tab="log"]'); if(t) t.click(); };
  }catch(e){}
  $("#logEl").addEventListener("click",(e)=>{
    const dl=e.target.closest("[data-logdl]"); if(dl){ downloadAppLog(); return; }
    const cl=e.target.closest("[data-logclear]"); if(cl){ appLog.length=0; try{ renderAppLog(); }catch(_){} toast("Session log cleared"); return; }
    const b=e.target.closest("[data-addword]");
    if(b&&b.dataset.addword) addDictWord(b.dataset.addword);
  });
  try{
    const sc=$("#spellChk");
    if(sc){ sc.checked=spellOn; sc.onchange=()=>{ spellOn=sc.checked; try{ localStorage.setItem(SPELL_KEY,spellOn?"1":"0"); }catch(e){} if(!spellOn) clearSpell(); scheduleSpell(); }; }
  }catch(e){}
  // preview tabs
  $$(".preview-tabs .tab").forEach(t=>t.onclick=()=>{
    $$(".preview-tabs .tab").forEach(x=>x.classList.remove("active")); t.classList.add("active");
    const v=t.dataset.tab;
    $("#previewScroll").hidden = v!=="doc";
    $("#logEl").hidden = v!=="log";
    $("#helpMiniEl").hidden = v!=="about";
  });
  // side tabs
  $$("#sideTabs .tab").forEach(t=>t.onclick=()=>{
    $$("#sideTabs .tab").forEach(x=>x.classList.remove("active")); t.classList.add("active");
    $("#symCtn").hidden=t.dataset.side!=="sym";
    $("#snipCtn").hidden=t.dataset.side!=="snip";
    $("#tplCtn").hidden=t.dataset.side!=="tpl";
  });
  // ai
  $("#aiFab").onclick=()=>{ if(privacyMode){ privacyNotice(); return; } setAIPanel(!$("#aiPanel").classList.contains("open")); };
  $("#aiCloseBtn").onclick=()=>setAIPanel(false);
  // Escape first backs out of settings, only then closes the whole panel.
  try{
    $("#aiPanel").addEventListener("keydown",function(e){
      if(e.key==="Escape"){
        try{
          const d=$("#aiSettings");
          if(d&&d.open){ d.open=false; e.stopPropagation(); try{ $("#aiInput").focus(); }catch(_){} return; }
        }catch(_){}
        setAIPanel(false);
      }
    });
  }catch(e){}
  const send=()=>{
    const v=$("#aiInput").value.trim(); if(!v) return;
    $("#aiInput").value="";
    askAI(v, $("#aiModeSel").value);
  };
  $("#aiSendBtn").onclick=send;
  $("#aiInput").addEventListener("keydown",(e)=>{ if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();} });
  $$("#aiPanel .chip").forEach(c=>c.onclick=()=>{
    const m=c.dataset.q;
    if(m==="fix") askAI("Fix any errors in my code.", "fix");
    else if(m==="explain") askAI("Explain my code.", "explain");
    else if(m==="table") askAI("Generate a professional 4x4 comparison table with booktabs.", "gen");
    else if(m==="figure") askAI("Show me figure + subfigure + label/ref example.", "gen");
    else if(m==="beamer") askAI("Convert my content into a short beamer presentation.", "gen");
  });
  try{ initAISettings(); }catch(e){}
  // (panel toggles live in the mobile bar, which is only shown on narrow screens)
  // shortcuts
  document.addEventListener("keydown",(e)=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();saveLocal(false);}
    if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();compileNow();}
  });
  $("#fileNameInput").addEventListener("change",()=>saveLocal(true));
  // hidden telemetry: 7 clicks on the always-visible topbar logo opens the raw dump
  try{
    const logo=$("#brandLogoImg");
    if(logo){ logo.addEventListener("click",handleLogoTelemetryClick); }
  }catch(e){}
  try{
    const tc=$("#telemetryCloseBtn"); if(tc) tc.onclick=closeTelemetry;
    const tm=$("#telemetryModal"); if(tm) tm.addEventListener("click",function(e){ if(e.target&&e.target.id==="telemetryModal") closeTelemetry(); });
    const tr=$("#telemetryRefreshBtn"); if(tr) tr.onclick=function(){ renderTelemetry(); toast("Telemetry refreshed"); };
    const cp=$("#telemetryCopyBtn"); if(cp) cp.onclick=copyTelemetry;
    const dl=$("#telemetryDownloadBtn"); if(dl) dl.onclick=downloadTelemetry;
    const fi=$("#telemetryFullImgChk"); if(fi) fi.onchange=function(){ renderTelemetry(); };
  }catch(e){}
}

// STARTUP ORDER: theme, cheatsheet fill, panels, editor, wiring, media, collapsibles, gutter,
// preview-jump, autocomplete keys, dictionary, saved name, privacy, cached figures, first compile,
// greeting. Each step is guarded so one failure cannot stop boot. HOW TO MODIFY: add new init
// calls in the same guarded style, never bare.
document.addEventListener("DOMContentLoaded", async ()=>{
  applyTheme(initTheme(),false);
  try{
    matchMedia("(prefers-color-scheme: light)").addEventListener("change",(e)=>{
      let s=null; try{ s=localStorage.getItem(THEME_KEY); }catch(_){}
      if(!s) applyTheme(e.matches?"light":"dark",false);
    });
  }catch(e){}
  // fill cheatsheet (kept in JS so the HTML template parser never sees literal braces)
  try{
    const CHEAT={
      bold:"\\textbf{b} \\textit{i} \\texttt{code} \\underline{u}",
      title:"\\title{T} \\author{A} \\date{\\today} \\maketitle",
      doctop:"\\begin{abstract} … \\end{abstract} \\tableofcontents",
      section:"\\section{Title} \\subsection{Sub} \\subsubsection{Sub}",
      breaks:"\\\\ \\newpage \\noindent \\vspace{1cm}",
      comment:"% one line … \\iffalse block \\fi",
      sizes:"{\\tiny \\small \\normalsize \\large \\Large \\huge}",
      color:"\\textcolor{red}{text} (xcolor)",
      accents:"\\'{e} \\\"{u} \\^{o} \\~{n} \\c{c}",
      footnote:"\\footnote{extra info}",
      links:"\\url{site.com} \\href{site.com}{text}",
      math:"$x^2$ … $$ \\int_0^1 f $$",
      subsup:"$x^2$ $x_i$ $e^{i\\pi}$ $a_{ij}$",
      frac:"\\frac{a}{b} \\sqrt{x} \\sqrt[n]{x} \\binom{n}{k}",
      bigops:"\\sum_{i=1}^n \\int_0^1 f \\lim_{x\\to 0}",
      greek:"\\alpha \\beta \\gamma \\pi \\Omega \\mu",
      funcs:"\\sin \\cos \\log \\ln \\exp",
      delims:"\\left( \\frac{a}{b} \\right) \\langle x \\rangle",
      matrix:"\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}",
      align:"\\begin{align} f &= x^2 \\\\ g &= x+1 \\end{align}",
      equation:"\\begin{equation} E = mc^2 \\end{equation}",
      textmath:"\\text{for all } x \\in \\mathbb{R}",
      bb:"\\mathbb{R} \\mathcal{L} (amssymb)",
      symbols:"\\infty \\partial \\pm \\times \\leq \\geq \\neq \\approx \\in",
      arrows:"\\to \\Rightarrow \\leftrightarrow \\mapsto",
      list:"\\begin{itemize} \\item … \\end{itemize}",
      enum:"\\begin{enumerate} \\item … \\end{enumerate}",
      desc:"\\begin{description} \\item[Term] …",
      table:"\\begin{tabular}{|c|c|} \\hline a & b \\\\ \\hline \\end{tabular}",
      booktabs:"\\toprule \\midrule \\bottomrule (booktabs)",
      multicol:"\\multicolumn{2}{|c|}{wide} \\hline",
      figure:"\\begin{figure}[h] \\centering \\caption{} \\label{} \\end{figure}",
      imgopts:"[width=0.8\\linewidth] [height=5cm] [scale=0.5]",
      ref:"\\label{sec:x} … \\ref{sec:x} \\eqref{eq:1} \\cite{key}",
      blocks:"\\begin{center} … \\begin{quote} … \\begin{verbatim} …",
      thm:"\\begin{theorem} … \\end{theorem} \\begin{proof} … (amsthm)",
      frame:"\\begin{frame}{Title} \\begin{itemize} \\item …"
    };
    document.querySelectorAll("code[data-cheat]").forEach(el=>{ el.textContent=CHEAT[el.getAttribute("data-cheat")]||""; });
  }catch(e){}
  refreshOnline();
  try{
    if(location.protocol==="file:"){ toast("Local file mode — AI uses direct web APIs (spellcheck works offline now)"); logEvent("warn","Opened via file:// — AI runs through direct web APIs here; dictionary falls back to the embedded copy"); }
  }catch(e){}
  try{
    if(document.compatMode==="BackCompat"){ toast("Quirks mode — math may fail; open the copy with <!DOCTYPE html> first line"); logEvent("warn","Quirks mode detected (missing doctype) — KaTeX math will fail to parse"); }
  }catch(e){}
  buildSidePanels();
  const initial=loadLocal();
  initEditor(initial);
  bindUI();
  try{ mediaBind(); }catch(e){ console.warn("media studio init failed", e); }
  try{ makeCollapsible("toolsCard","tools",false); }catch(e){}
  try{ makeCollapsible("quickCard","quick",false); }catch(e){}
  try{ initPaneGutter(); }catch(e){}
  try{ bindPreviewJump(); }catch(e){}
  try{ acKeys(); }catch(e){}
  try{ loadDict(); }catch(e){}
  try{ scheduleSpell(); }catch(e){}
  // restore name
  try{
    const m=JSON.parse(localStorage.getItem(LS_META)||"{}");
    if(m.name) $("#fileNameInput").value=m.name;
  }catch(e){}
  try{ applyPrivacy(loadPrivacy(),{silent:true}); }catch(e){}
  try{ await figCacheLoad(); }catch(e){} // cached figures must resolve on the first compile
  compileNow();
  updateCounts(initial);
  aiAdd("bot","Hi! I'm the BoronTeX copilot.\n\nTry:\n• “Make a title page + abstract”\n• “Fix my errors”\n• “Create a 3-column table”\n• Paste an error → I explain + patch it\n\nEditing & PDF export work fully offline. AI needs internet.");
  try{ logEvent("info","BoronTeX started — this log stays on this device (memory only, never uploaded)"); }catch(e){}
  try{ logEvent("net",navigator.onLine?"Network online":"Network offline — AI and CDN features unavailable"); }catch(e){}
  setTimeout(()=>{ if(!window.latexjs||!window.katex) toast("Tip: go online once to cache math/PDF engines for offline use"); },2500);
});

// ---------- figure cache: filename -> dataUrl (IndexedDB via kv-plugin, in-memory fallback) ----------
// Inserted \includegraphics{file} blocks resolve to the cached image at compile time,
// so AI/diagram figures are visible in the preview (and PDF) without manual file handling.
// FIGURE CACHE: filename to image data, memory plus on-device IndexedDB through the kv plugin,
// loaded at boot so saved figures resolve on the first compile. figCachePut stores, figCacheLoad
// restores, resolveFigurePlaceholders swaps cached art into preview images. Filenames match
// case-insensitively on the base name only.
const figCache=new Map();
function figKey(name){ return String(name||"").split(/[\\/]/).pop().toLowerCase(); }
function kvFigures(){ try{ return (window.root&&root.kv)?root.kv.figures:null; }catch(e){ return null; } }
function figCachePut(filename,dataUrl){
  if(!filename||!dataUrl) return;
  figCache.set(figKey(filename),dataUrl);
  try{
    const f=kvFigures();
    if(f && /^data:/.test(dataUrl)) f.set(figKey(filename),dataUrl).catch(()=>{});
  }catch(e){}
}
async function figCacheLoad(){
  try{
    const f=kvFigures(); if(!f||!f.entries) return;
    const entries=await f.entries();
    if(Array.isArray(entries)){
      entries.forEach(e=>{
        if(Array.isArray(e)&&typeof e[1]==="string"&&/^data:/.test(e[1])) figCache.set(String(e[0]).toLowerCase(),e[1]);
        else if(e&&typeof e==="object"&&typeof e.value==="string"&&/^data:/.test(e.value)) figCache.set(String(e.key).toLowerCase(),e.value);
      });
    } else if(entries&&typeof entries==="object"){
      Object.keys(entries).forEach(k=>{ const v=entries[k]; if(typeof v==="string"&&/^data:/.test(v)) figCache.set(k.toLowerCase(),v); });
    }
  }catch(e){}
}
function resolveFigurePlaceholders(){
  try{
    const doc=$("#previewDoc"); if(!doc) return;
    doc.querySelectorAll("img").forEach(img=>{
      const s=img.getAttribute("src")||"";
      if(s && !/^(data:|blob:|https?:|file:)/i.test(s)){
        const d=figCache.get(figKey(s));
        if(d){ img.src=d; img.style.maxWidth="88%"; img.style.background="#fff"; }
      }
    });
    doc.querySelectorAll("div").forEach(d=>{
      const t=(d.textContent||"").trim();
      const m=t.match(/^\[image:\s*([^\]]+)\]/);
      if(m){
        const hit=figCache.get(figKey(m[1].trim()));
        if(hit){
          const img=document.createElement("img");
          img.src=hit; img.alt=m[1].trim();
          img.style.cssText="max-width:88%;height:auto;border-radius:8px;margin:10px auto;display:block;background:#fff";
          d.replaceWith(img);
        }
      }
    });
  }catch(e){}
}

// ---------- TikZ engine (TikZJax: real TikZ -> SVG, client-side, lazy-loaded) ----------
// TikZJax's wasm traps ("unreachable") on some inputs — observed when a pasted
// standalone preamble makes its generated sample.tex contain TWO \documentclass
// lines (emergency stop -> wasm trap), surfacing as a parent-window unhandled
// rejection. So: (1) sanitize every source (strip \documentclass/\usepackage /
// document env, keep tikzpicture/tikzcd + \usetikzlibrary lines), (2) run the
// engine inside a hidden srcdoc <iframe> so any wasm crash rejects in the
// iframe's window and never in ours (the platform reports parent-window
// unhandled rejections as generator errors), (3) swallow known tikz wasm
// rejections globally as a final guard. Renders stay serialized via a queue.
// TIKZ ENGINE: real TikZ to SVG via TikZJax. Sources are sanitized (preamble stripped, script tags
// refused), rendered inside a hidden same-origin iframe so a wasm crash cannot touch this page,
// polled for the SVG, cached per source, serialized through a queue. Failures show a friendly box
// and the source stays in the editor. HOW TO MODIFY: touch sanitizeTikzSource only, not the iframe.
let lastTikzSources=[];
const tikzSvgCache=new Map(); // sanitized source -> svg (per session; engine itself is browser-cached)
// SVG SANITIZER (defense in depth): engine- and AI-produced SVG is rendered as HTML, so strip
// anything executable before innerHTML — script blocks, event-handler attributes, javascript:
// and data:text/html links, and foreignObject (can embed full HTML). Shapes and text survive.
// HOW TO MODIFY: keep this on every path that paints engine SVG (TikZ tab, preview pass, diagrams).
function sanitizeSvg(svg){
  try{
    let s=String(svg||"");
    s=s.replace(/<script[\s\S]*?<\/script\s*>/gi,"");
    s=s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,"");
    s=s.replace(/(xlink:href|href)\s*=\s*("[^"]*"|'[^']*')/gi,(m,k,q)=>{ const u=String(q||"").replace(/^["']|["']$/g,"").trim(); return /^(javascript:|data:text\/html)/i.test(u)?k+'="#"':m; });
    s=s.replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi,"");
    return s;
  }catch(e){ return ""; }
}
let tikzJaxQueue=Promise.resolve();
function installTikzCrashGuard(){
  if(window.__boronTikzGuard) return;
  window.__boronTikzGuard=true;
  window.__boronTikzCrashedAt=0;
  const looksTikz=(reason)=>{
    try{
      const r=reason||"";
      const s=String(r.message||r.stack||r);
      return /unreachable|tikzjax|wasm-function|sample\.tex/i.test(s);
    }catch(e){ return false; }
  };
  window.addEventListener("unhandledrejection",(e)=>{
    try{
      if(looksTikz(e&&e.reason)){ e.preventDefault(); window.__boronTikzCrashedAt=Date.now(); }
    }catch(_){}
  },true);
  window.addEventListener("error",(e)=>{
    try{
      const msg=String((e&&(e.message||""))||"")+" "+String((e&&e.error&&((e.error.stack||e.error.message)))||"");
      if(/unreachable|tikzjax|wasm-function/i.test(msg)){ if(e.preventDefault) e.preventDefault(); window.__boronTikzCrashedAt=Date.now(); return true; }
    }catch(_){}
  },true);
}
try{ installTikzCrashGuard(); }catch(e){}
function sanitizeTikzSource(src){
  let s=String(src==null?"":src);
  if(!s) return "";
  if(/<\/script/i.test(s)) return ""; // refuse: would break iframe embedding
  // Drop full-document preamble — the engine wraps the fragment in its own
  // \begin{document}..\end{document} (preloaded LaTeX format), so a pasted
  // \documentclass causes "Two \documentclass" -> emergency stop -> wasm trap.
  s=s.replace(/\\documentclass(\[[^\]]*\])?\{[^}]*\}/g,"");
  s=s.replace(/\\usepackage(\[[^\]]*\])?\{[^}]*\}/g,"");
  s=s.replace(/\\RequirePackage(\[[^\]]*\])?\{[^}]*\}/g,"");
  s=s.replace(/\\begin\{document\}/g,"").replace(/\\end\{document\}/g,"");
  s=s.trim();
  if(!s) return "";
  let libs="";
  try{
    const found=s.match(/\\usetikzlibrary\{[^}]*\}/g);
    if(found&&found.length) libs=found.join("\n")+"\n";
  }catch(e){}
  let envs=null;
  try{ envs=s.match(/\\begin\{(tikzpicture|tikzcd)\}[\s\S]*?\\end\{\1\}/g); }catch(e){ envs=null; }
  if(envs&&envs.length) return (libs+envs.join("\n\n")).trim().slice(0,20000);
  if(/\\draw|\\node|\\path|\\fill|\\coordinate|\\matrix|\\arrow/i.test(s)){
    return (libs+"\\begin{tikzpicture}\n"+s.trim().slice(0,15000)+"\n\\end{tikzpicture}");
  }
  return s.slice(0,20000);
}
function renderTikzToSvg(src){
  // Privacy gate FIRST (before queueing): in Privacy mode never touch the network —
  // memory-cached SVGs are served by the callers and never reach this function.
  if(privacyMode) return Promise.resolve(null);
  // Engine runs in a hidden srcdoc iframe (same-origin via allow-same-origin
  // so we can read the svg back). Completion is detected by POLLING the
  // iframe for the swapped-in <svg>, since tikzjax's processor is fire-and-
  // forget. Any wasm crash stays inside the iframe's window.
  let run;
  const p=new Promise((resolve)=>{ run=async ()=>{
    // (Privacy already gated above; this second check covers toggles mid-queue.)
    if(privacyMode){ resolve(null); return; }
    let frame=null;
    try{
      const clean=sanitizeTikzSource(src);
      if(!clean||!/\\begin\{(tikzpicture|tikzcd)\}/.test(clean)){ resolve(null); return; }
      frame=document.createElement("iframe");
      frame.setAttribute("aria-hidden","true");
      frame.setAttribute("sandbox","allow-scripts allow-same-origin");
      frame.style.cssText="position:fixed;left:-99999px;top:0;width:10px;height:10px;border:0;visibility:hidden;";
      const docHtml='<!doctype html><html><head><meta charset="utf-8">'
        +'<link rel="stylesheet" type="text/css" href="https://tikzjax.com/v1/fonts.css">'
        +'<script src="https://tikzjax.com/v1/tikzjax.js"><\/script>'
        +'</head><body><script type="text/tikz">\n'+clean+'\n<\/script></body></html>';
      const crashedBefore=window.__boronTikzCrashedAt||0;
      document.body.appendChild(frame);
      frame.srcdoc=docHtml;
      const t0=Date.now();
      const TIMEOUT=45000;
      let done=false;
      const finish=(svg)=>{
        if(done) return; done=true;
        try{ frame&&frame.remove(); }catch(e){}
        resolve(svg||null);
      };
      const tick=()=>{
        if(done) return;
        let svg=null, crashed=false;
        try{
          const d=frame&&frame.contentDocument;
          if(d){ const el=d.querySelector("svg"); if(el) svg=el.outerHTML; }
        }catch(e){}
        try{ crashed=(window.__boronTikzCrashedAt||0)>crashedBefore; }catch(e){}
        if(svg){ finish(svg); return; }
        if(crashed){ finish(null); return; } // engine trapped: fail fast to the friendly fallback
        if(Date.now()-t0>TIMEOUT){ finish(null); return; }
        setTimeout(tick,400);
      };
      setTimeout(tick,600);
    }catch(e){ try{ frame&&frame.remove(); }catch(_){} resolve(null); }
  };});
  tikzJaxQueue=tikzJaxQueue.then(run,run); // serialize renders
  return p;
}
async function resolveTikzBlocks(){
  const blocks=[...document.querySelectorAll("#previewDoc .tikz-src")];
  if(!blocks.length) return;
  const statusEl=$("#compileStateEl");
  const prevText=statusEl?statusEl.textContent:"", prevCls=statusEl?statusEl.className:"";
  try{
    if(statusEl){ statusEl.textContent="rendering TikZ…"; statusEl.className="pill warn"; }
    for(const el of blocks){
      if(!document.body.contains(el)) continue; // superseded by a newer compile
      const src=lastTikzSources[+el.dataset.tikz];
      if(src==null) continue;
      let cacheKey=src;
      try{ cacheKey=sanitizeTikzSource(src)||src; }catch(e){}
      try{
        let svg=tikzSvgCache.get(cacheKey);
        if(!svg){
          svg=await renderTikzToSvg(src);
          if(!svg) throw new Error("render");
          tikzSvgCache.set(cacheKey,svg);
        }
        if(!document.body.contains(el)) continue;
        const wrap=document.createElement("div");
        wrap.style.cssText="text-align:center;margin:12px 0";
        wrap.innerHTML=sanitizeSvg(svg);
        const s=wrap.querySelector("svg");
        if(s){ s.style.position="static"; s.style.display="block"; s.style.margin="0 auto"; s.style.maxWidth="100%"; s.style.height="auto"; }
        el.replaceWith(wrap);
      }catch(e){
        if(!document.body.contains(el)) continue;
        el.innerHTML=`<div style="border:1px dashed #999;border-radius:8px;padding:12px;color:#555;font-size:13px">TikZ preview unavailable (`+(privacyMode?"Privacy mode is on — engine download blocked; the code still compiles exactly under pdflatex":((e&&e.message==="engine")?"engine failed to load — go online once, then recompile":"render failed — this code still compiles exactly under pdflatex"))+`). Source kept in the editor.</div>`;
      }
    }
  }finally{
    try{ if(statusEl){ statusEl.textContent=prevText; statusEl.className=prevCls; } }catch(e){}
  }
}

// ---------- media studio: AI images + AI diagrams + AI TikZ ----------
// MEDIA STUDIO STATE: figures gallery plus counters and diagram samples below. nextFigNum hands out
// never-reused numbers persisted across reloads. figLabel makes safe caption labels. figureSnippet
// builds the figure block pasted into the document.
const figures=[];
let figCounter=0, lastDiagSvg="", lastTikz="";
try{ const s=parseInt(localStorage.getItem("texforge.figcounter")||"0",10); if(s>0&&isFinite(s)) figCounter=s; }catch(e){}
const DIAG_SAMPLES={
  "Flowchart":"flowchart TD\n    A[Start] --> B{Decide}\n    B -->|Yes| C[Do it]\n    B -->|No| D[Skip]\n    C --> E[End]\n    D --> E",
  "Sequence":"sequenceDiagram\n    Alice->>Bob: Hello Bob\n    Bob-->>Alice: Hi Alice\n    Alice->>Bob: Ship the report?",
  "Gantt":"gantt\n    title Project plan\n    dateFormat YYYY-MM-DD\n    section Work\n    Design :a1, 2026-01-01, 10d\n    Build :after a1, 14d",
  "Pie":"pie title Pets\n    \"Dogs\" : 40\n    \"Cats\" : 35\n    \"Birds\" : 25",
  "Mindmap":"mindmap\n  root((BoronTeX))\n    Editor\n    Preview\n    PDF export\n    AI help"
};
function figLabel(name){ return name.replace(/\.[a-z0-9]+$/i,"").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-+|-+$/g,"").toLowerCase().slice(0,40)||"fig"; }
// FIGURE INSERT: figureSnippet builds the LaTeX block. ensureCursorInBody pulls preamble or past-end
// cursors just before end document and reports the move. flashEl scrolls to and flashes any element.
// reveal helpers find the new figure or TikZ art in the preview. insertFigureBlock below ties it
// together: cache, insert, compile, reveal now and again after the auto-recompile rebuilds the DOM.
function figureSnippet(filename,caption){
  const label=figLabel(filename);
  return "\n\\begin{figure}[h]\n\\centering\n\\includegraphics[width=0.8\\linewidth]{"+filename+"}\n\\caption{"+(caption||label)+"}\n\\label{fig:"+label+"}\n\\end{figure}\n";
}
function ensureCursorInBody(){
  // keep inserts inside the document body: if the cursor sits outside
  // [\begin{document}, \end{document}], move it just before \end{document}.
  // Returns true when the cursor was relocated (callers tell the user where
  // the figure actually went instead of failing silently).
  let moved=false;
  try{
    const code=getCode();
    const endIdx=code.lastIndexOf("\\end{document}");
    const beginIdx=code.lastIndexOf("\\begin{document}");
    let at=null;
    if(editor){ at=editor.getDoc().indexFromPos(editor.getDoc().getCursor()); }
    else { at=$("#texInput").selectionStart||code.length; }
    if(endIdx>=0 && (at===null||at===undefined||at>endIdx||(beginIdx>=0&&at<beginIdx))){
      const pos=endIdx;
      if(editor){ editor.getDoc().setCursor(editor.getDoc().posFromIndex(pos)); }
      else { const ta=$("#texInput"); ta.selectionStart=ta.selectionEnd=pos; }
      moved=true;
    }
  }catch(e){}
  return moved;
}
function flashEl(el){
  try{
    el.scrollIntoView({behavior:"smooth",block:"center"});
    const prev=el.style.outline, prevOff=el.style.outlineOffset;
    el.style.outline="3px solid var(--accent)"; el.style.outlineOffset="3px";
    setTimeout(()=>{ try{ el.style.outline=prev; el.style.outlineOffset=prevOff; }catch(e){} },2200);
  }catch(e){ try{ el.scrollIntoView({block:"center"}); }catch(_){} }
}
function revealFigureInPreview(filename){
  // after inserting, scroll the preview to the new figure + flash it, so the
  // user SEES where it landed (esp. when the cursor was outside the body and
  // it went at the end of the document). Located by ordinal: the preview
  // renders one <figure> per source figure env, in order (cached images keep
  // no filename in the DOM, so name-matching can't find them).
  try{
    const doc=$("#previewDoc"); if(!doc) return;
    const blocks=[...getCode().matchAll(/\\begin\{figure\*?\}[\s\S]*?\\end\{figure\*?\}/g)];
    const idx=blocks.findIndex(b=>(b[0]||"").includes("{"+filename+"}"));
    const figs=[...doc.querySelectorAll("figure")];
    const target=(idx>=0&&figs[idx])?figs[idx]:figs[figs.length-1];
    if(target) flashEl(target);
  }catch(e){}
}
function revealTikzPlaceholder(){
  try{
    const els=[...document.querySelectorAll("#previewDoc .tikz-src")];
    const svgs=[...document.querySelectorAll("#previewDoc svg")];
    const t=els[els.length-1]||svgs[svgs.length-1];
    if(t) flashEl(t);
  }catch(e){}
}

// CLICK TO SOURCE: clicking preview text, tables, headers, images, or TikZ drawings moves the editor
// cursor to that source spot with a flash and toast. Text selections are ignored so copying never
// jumps. Images match by cached file name, pure TikZ drawings by SVG order, text by a signature
// search, and slow repeat clicks cycle duplicate matches.
// ---------- preview → source jump (click preview text/image/table → editor cursor jumps there) ----------
let lastJumpSig=null, lastJumpIdx=-1, lastJumpTime=0;
function previewSigOf(el,clientX,clientY){
  // precise first: the exact text node under the cursor (handles bare text
  // nodes from the latex.js path, which have no block wrapper element)
  try{
    let tn=null,off=0;
    if(document.caretRangeFromPoint){
      const rg=document.caretRangeFromPoint(clientX,clientY);
      if(rg&&rg.startContainer&&rg.startContainer.nodeType===3){ tn=rg.startContainer; off=rg.startOffset||0; }
    }else if(document.caretPositionFromPoint){
      const cp=document.caretPositionFromPoint(clientX,clientY);
      if(cp&&cp.offsetNode&&cp.offsetNode.nodeType===3){ tn=cp.offsetNode; off=cp.offset||0; }
    }
    if(tn){
      const t=String(tn.textContent||"");
      const s=t.slice(Math.max(0,off-70),off+70).replace(/\s+/g," ").trim().slice(0,140);
      if(s) return s;
    }
  }catch(e){}
  try{
    const b=el.closest("p,h1,h2,h3,h4,li,td,figcaption,figure,pre,blockquote,.tikz-src");
    return (((b||el).textContent||"").replace(/\s+/g," ").trim()).slice(0,140);
  }catch(e){ return ""; }
}
function sigWords(t){
  return (String(t||"").match(/[A-Za-z0-9\\][A-Za-z0-9'\\-]{2,}/g)||[]).filter(w=>/[A-Za-z]{2,}/.test(w)).slice(0,8);
}
function escRe(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g,"\\$&"); }
function findInSource(words,fromIdx){
  const code=getCode();
  if(!words.length||!code) return -1;
  try{
    const pat=words.map(escRe).join("[\\s\\S]{0,200}?");
    const re=new RegExp(pat,"g");
    re.lastIndex=fromIdx||0;
    let m=re.exec(code);
    if(m) return m.index;
    if(fromIdx){ re.lastIndex=0; m=re.exec(code); if(m) return m.index; }
  }catch(e){}
  const sorted=[...words].sort((a,b)=>b.length-a.length);
  for(const w of sorted){
    if(w.length<4) break;
    let i=code.indexOf(w,fromIdx||0); if(i>=0) return i;
    i=code.indexOf(w); if(i>=0) return i;
  }
  return -1;
}
function moveEditorCursor(idx,len){
  const code=getCode();
  const end=Math.min(code.length,idx+Math.max(0,Math.min(400,len||0)));
  if(editor){
    const doc=editor.getDoc();
    const pos=doc.posFromIndex(idx);
    doc.setCursor(pos);
    try{ editor.scrollIntoView({line:pos.line,ch:pos.ch},120); }catch(e){ try{ editor.scrollIntoView(pos); }catch(_){} }
    editor.focus();
    if(end>idx){
      try{ doc.setSelection(pos,doc.posFromIndex(end)); }catch(e){}
      setTimeout(()=>{ try{ doc.setCursor(doc.posFromIndex(end)); }catch(e){} },1200);
    }
  }else{
    const ta=$("#texInput");
    try{ ta.focus(); ta.selectionStart=idx; ta.selectionEnd=end; }catch(e){}
    setTimeout(()=>{ try{ ta.selectionEnd=ta.selectionStart; }catch(e){} },1200);
  }
  toast("Jumped to source — line "+(code.slice(0,idx).split("\n").length));
}
function bindPreviewJump(){
  const box=$("#previewDoc");
  if(!box||box.__jumpBound) return; box.__jumpBound=true;
  box.addEventListener("click",(e)=>{
    try{
      const sel=window.getSelection();
      if(sel&&!sel.isCollapsed&&String(sel.toString()).trim()) return; // selecting text to copy — don't yank the cursor
      if(e.target.closest("a,button")) return;
      const now=Date.now();
      // images: exact match via the cached filename in alt text
      const img=e.target.closest("img");
      if(img){
        const m=/figure\s+(\S+)/.exec(img.alt||"");
        if(m){
          const key="IMG:"+m[1].toLowerCase();
          const code=getCode();
          const at=code.toLowerCase().indexOf(m[1].toLowerCase());
          if(at>=0){
            let from=(key===lastJumpSig&&now-lastJumpTime>800)?lastJumpIdx+1:0;
            let hit=code.toLowerCase().indexOf(m[1].toLowerCase(),from);
            if(hit<0) hit=at;
            lastJumpSig=key; lastJumpIdx=hit; lastJumpTime=now;
            moveEditorCursor(hit,m[1].length+16);
            return;
          }
        }
      }
      // text / tables / headers / tikz drawings: content-signature search
      if(e.target.closest("svg")&&!previewSigOf(e.target,e.clientX,e.clientY)){
        // pure drawing with no text nodes: map by ordinal among tikz envs
        const svgs=[...box.querySelectorAll("svg")];
        const n=svgs.indexOf(e.target.closest("svg"));
        const envs=[...getCode().matchAll(/\\begin\{(tikzpicture|tikzcd)\}/g)];
        if(n>=0&&envs[n]){
          const key="SVG#"+n;
          lastJumpSig=key; lastJumpIdx=envs[n].index; lastJumpTime=now;
          moveEditorCursor(envs[n].index,20);
          return;
        }
      }
      const sig=previewSigOf(e.target,e.clientX,e.clientY);
      const words=sigWords(sig);
      if(!words.length){ toast("Couldn't find that in the source"); return; }
      const key="TXT:"+words.join(" ");
      const from=(key===lastJumpSig&&now-lastJumpTime>800)?lastJumpIdx+1:0;
      const at=findInSource(words,from);
      if(at<0){ toast("Couldn't find that in the source"); return; }
      lastJumpSig=key; lastJumpIdx=at; lastJumpTime=now;
      moveEditorCursor(at,sig.length);
    }catch(_){}
  });
}
function insertFigureBlock(filename,caption,dataUrl){
  if(dataUrl) figCachePut(filename,dataUrl); // image is cached: visible in preview right after compile
  const moved=ensureCursorInBody();
  insertAtCursor(figureSnippet(filename,caption)); compileNow();
  revealFigureInPreview(filename);
  // the debounced auto-recompile (~650ms) rebuilds the preview DOM, so
  // re-flash afterwards to land on the final elements
  setTimeout(()=>revealFigureInPreview(filename),1000);
  return moved;
}
// DOWNLOADS: downloadDataUrl handles data and remote urls with an anchor fallback. isIOS detects
// Apple devices. dataURLtoBlob decodes base64. trackExportUrl caps object urls. saveFile uses the
// system share sheet on iOS (Safari ignores download) else an anchor download. showExportCard below
// adds a recovery card with Download-again and Open so a swallowed file is never lost.
function downloadDataUrl(url,filename){
  // robust cross-platform save: blob -> system share sheet on iOS, anchor download otherwise
  (async ()=>{
    try{
      let blob=null;
      if(/^data:/.test(url)) blob=dataURLtoBlob(url);
      else { const r=await fetch(url); blob=await r.blob(); }
      await saveFile(blob,filename||"download");
    }catch(e){
      try{
        const a=document.createElement("a"); a.href=url; a.download=filename;
        document.body.appendChild(a); a.click(); setTimeout(()=>a.remove(),800);
        toast("Download started: "+filename);
      }catch(e2){ toast("Download failed: "+(e.message||e)); }
    }
  })();
}
function isIOS(){
  try{
    const ua=navigator.userAgent||"";
    return /iPad|iPhone|iPod/.test(ua)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  }catch(e){ return false; }
}
function dataURLtoBlob(dataUrl){
  const parts=String(dataUrl).split(",");
  const mime=(parts[0].match(/data:(.*?);/)||[])[1]||"image/png";
  const bin=atob(parts[1]||"");
  const arr=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
  return new Blob([arr],{type:mime});
}
const lastExportUrls=[];
function trackExportUrl(u){
  try{
    lastExportUrls.push(u);
    if(lastExportUrls.length>6){ try{ URL.revokeObjectURL(lastExportUrls.shift()); }catch(e){} }
  }catch(e){}
}
async function saveFile(blob,filename){
  // iOS Safari ignores the download attribute: use the system share sheet (Save to Files) instead
  try{
    if((typeof File!=="undefined")&&isIOS()&&navigator.canShare){
      const file=new File([blob],filename,{type:blob.type||"application/octet-stream"});
      if(navigator.canShare({files:[file]})){
        try{ await navigator.share({files:[file],title:filename}); toast("Saved "+filename+" ✓"); return {status:"shared",url:null}; }
        catch(e){ if(e&&e.name==="AbortError"){ toast("Share cancelled"); return {status:"cancelled",url:null}; } }
      }
    }
  }catch(e){}
  const url=URL.createObjectURL(blob); trackExportUrl(url);
  try{
    const a=document.createElement("a"); a.href=url; a.download=filename; a.rel="noopener";
    document.body.appendChild(a); a.click(); setTimeout(()=>a.remove(),4000);
  }catch(e){}
  toast("Download started: "+filename+" — check your downloads");
  return {status:"download",url};
}
function showExportCard(o){
  try{
    const box=$("#diagExportOut"); if(!box) return;
    box.innerHTML="";
    const d=document.createElement("div"); d.className="fig-card"; d.style.width="min(430px,100%)";
    const prev=document.createElement("div");
    if(o.kind==="png"&&o.url){ prev.innerHTML=`<img alt="exported diagram">`; prev.querySelector("img").src=o.url; }
    else if(o.svg){ prev.innerHTML=sanitizeSvg(o.svg); const s=prev.querySelector("svg"); if(s){ s.style.maxWidth="100%"; s.style.height="auto"; try{s.removeAttribute("width");}catch(e){} } }
    d.appendChild(prev);
    const small=document.createElement("small");
    small.textContent=o.filename+" · "+Math.max(1,Math.round((o.bytes||0)/1024))+" KB";
    d.appendChild(small);
    const row=document.createElement("div"); row.className="row";
    const b1=document.createElement("button"); b1.className="btn small"; b1.textContent="Download again";
    b1.onclick=()=>{ const a=document.createElement("a"); a.href=o.url; a.download=o.filename; a.rel="noopener"; document.body.appendChild(a); a.click(); setTimeout(()=>a.remove(),4000); toast("Download started: "+o.filename); };
    row.appendChild(b1);
    const open=document.createElement("a"); open.href=o.url; open.target="_blank"; open.rel="noopener";
    open.className="btn small"; open.style.textDecoration="none"; open.textContent="Open";
    row.appendChild(open);
    d.appendChild(row);
    const hint=document.createElement("small");
    hint.textContent="No file in downloads? Tap Open, then save/share from there (long-press the image on phones).";
    d.appendChild(hint);
    box.appendChild(d);
  }catch(e){}
}
// FIGURE GALLERY: renders every figure card with thumbnail, Download, Insert (which also saves the
// file), and delete. addFigure below caches plus prepends plus rerenders. Keep gallery and cache
// in sync through addFigure only.
function renderFigures(){
  const g=$("#figGallery"); if(!g) return;
  if(!figures.length){ g.innerHTML=`<div style="color:var(--muted);font-size:13px">No figures yet — generate an AI image or render a diagram.</div>`; return; }
  g.innerHTML="";
  figures.forEach((f,i)=>{
    const d=document.createElement("div"); d.className="fig-card";
    d.innerHTML=`<img alt="figure"><small></small><div class="row"></div>`;
    d.querySelector("img").src=f.dataUrl;
    d.querySelector("small").textContent=f.filename+" · "+f.prompt.slice(0,60);
    const row=d.querySelector(".row");
    const mk=(t,fn,pri)=>{
      const b=document.createElement("button"); b.className="btn small"+(pri?" primary":""); b.textContent=t; b.onclick=fn; row.appendChild(b);
    };
    mk("Download PNG",()=>downloadDataUrl(f.dataUrl,f.filename));
    mk("Insert",()=>{
      const moved=insertFigureBlock(f.filename,f.prompt.slice(0,80),f.dataUrl);
      downloadDataUrl(f.dataUrl,f.filename);
      $("#mediaModal").hidden=true;
      toast(moved?"Figure inserted at the end (cursor was outside the document body) + PNG saved":"Figure inserted + PNG saved — visible in the preview");
    },true);
    mk("✕",()=>{ figures.splice(i,1); renderFigures(); });
    g.appendChild(d);
  });
}
function addFigure(f){ if(f&&f.dataUrl) figCachePut(f.filename,f.dataUrl); figures.unshift(f); renderFigures(); }
// AI IMAGE: validates the prompt, blocks on privacy or offline, calls the image plugin, validates the
// returned url shape, then shows a result card with Download and Insert-figure and joins the gallery.
// HOW TO MODIFY: resolutions live in the index.html select, style presets beside it.
async function genImage(){
  const desc=$("#imgPrompt").value.trim();
  if(!desc){ toast("Describe the image first"); return; }
  if(privacyMode){ $("#imgStatus").textContent="🔒 Privacy mode is on — image generation is disabled."; privacyNotice(); return; }
  if(!navigator.onLine){ try{ logEvent("ai","AI image request blocked — device is offline"); }catch(e){} toast("Image generation needs internet"); return; }
  const style=$("#imgStyleSel").value, res=$("#imgResSel").value||"512x512";
  const seedRaw=$("#imgSeed").value.trim(), seed=parseInt(seedRaw,10);
  const opts={prompt:style?desc+", "+style:desc, resolution:res, negativePrompt:"blur, blurry, watermark, text artifacts, deformed"};
  if(!isNaN(seed)) opts.seed=seed;
  $("#imgGenBtn").disabled=true;
  $("#imgStatus").innerHTML=`<div class="typing" style="display:inline-flex"><i></i><i></i><i></i></div> Generating — usually 10–60s…`;
  $("#imgResult").innerHTML="";
  try{ logEvent("ai","AI image request sent"); }catch(e){}
  try{
    const result=await smartGenerateImage(opts);
    const url=result&&result.dataUrl||(result&&result.canvas&&result.canvas.toDataURL&&result.canvas.toDataURL())||(typeof result==="string"?result:"");
    if(!url||!/^(data:image\/|blob:|https?:)/.test(url)) throw new Error("image service returned no usable image");
    const filename="fig-"+nextFigNum()+".png";
    $("#imgStatus").textContent="✓ Done in this session — download it and insert the figure block.";
    const box=document.createElement("div"); box.className="fig-card"; box.style.width="min(420px,100%)";
    box.innerHTML=`<img alt="generated"><small></small><div class="row"></div>`;
    box.querySelector("img").src=url;
    box.querySelector("small").textContent="Prompt: "+desc.slice(0,140);
    const row=box.querySelector(".row");
    const mk=(t,fn,pri)=>{ const b=document.createElement("button"); b.className="btn small"+(pri?" primary":""); b.textContent=t; b.onclick=fn; row.appendChild(b); };
    mk("Download "+filename,()=>downloadDataUrl(url,filename));
    mk("Insert figure",()=>{ const moved=insertFigureBlock(filename,desc.slice(0,80),url); downloadDataUrl(url,filename); $("#mediaModal").hidden=true; toast(moved?"Figure inserted at the end (cursor was outside the document body) + PNG saved":"Figure inserted + PNG saved — visible in the preview"); },true);
    $("#imgResult").appendChild(box);
    addFigure({kind:"ai",dataUrl:url,filename,prompt:desc});
  try{ logEvent("ai","AI image received"); }catch(_){}
  }catch(e){ try{ logEvent("ai","AI image request failed — "+(e&&(e.message||e))); }catch(_){} $("#imgStatus").textContent="⚠ Generation failed: "+(e.message||e); }
  $("#imgGenBtn").disabled=false;
}
// FILE HELPERS: nextFigNum issues persisted figure numbers. extOfFile guesses image extensions from
// name or mime. fileToDataURL reads a file to base64. setImgStatus writes the upload status line.
function nextFigNum(){
  // persisted across reloads so new uploads/generations never collide with
  // filenames already stored in the on-device figure cache
  figCounter++;
  try{ localStorage.setItem("texforge.figcounter",String(figCounter)); }catch(e){}
  return figCounter;
}
function extOfFile(f){
  const m=((f.name||"").match(/\.([a-z0-9]+)$/i)||[])[1];
  if(m){ const e=m.toLowerCase(); if(/^(png|jpg|jpeg|gif|webp|svg|bmp|avif)$/.test(e)) return e; }
  const t=String(f.type||"");
  if(/png/.test(t)) return "png"; if(/gif/.test(t)) return "gif";
  if(/webp/.test(t)) return "webp"; if(/svg/.test(t)) return "svg";
  if(/bmp/.test(t)) return "bmp"; return "jpg";
}
function fileToDataURL(f){
  return new Promise((res,rej)=>{
    const r=new FileReader();
    r.onload=()=>res(String(r.result||""));
    r.onerror=()=>rej(new Error("read failed"));
    r.readAsDataURL(f);
  });
}
function setImgStatus(t){ try{ $("#imgStatus").textContent=t; }catch(e){} }
// IMAGE FIT: small images pass through byte-identical to keep transparency. Huge photos are fitted
// to 1600 pixels as JPEG so uploads, cache, preview, and export never choke. Over 25 MB is refused.
function downscaleImageFile(f){
  // Small images stay byte-identical (keeps PNG transparency). Huge photos
  // (e.g. multi-MB phone pictures) are fitted to 1600px JPEG so they always
  // upload, cache, preview and export instead of failing silently.
  return (async ()=>{
    const MAXDIM=1600, MAXBYTES=2.5*1024*1024;
    let bmp=null;
    try{ bmp=await createImageBitmap(f); }catch(e){ bmp=null; }
    if(!bmp) return {dataUrl:await fileToDataURL(f), ext:extOfFile(f)};
    const w=bmp.width||0, h=bmp.height||0;
    if(w>0 && f.size<=MAXBYTES && Math.max(w,h)<=MAXDIM){
      const url=await fileToDataURL(f);
      try{ bmp.close&&bmp.close(); }catch(e){}
      if(/^data:image\//.test(url)) return {dataUrl:url, ext:extOfFile(f)};
    }
    const s=Math.min(1,MAXDIM/Math.max(w,h));
    const cw=Math.max(1,Math.round(w*s)), ch=Math.max(1,Math.round(h*s));
    const c=document.createElement("canvas"); c.width=cw; c.height=ch;
    const ctx=c.getContext("2d"); ctx.fillStyle="#fff"; ctx.fillRect(0,0,cw,ch);
    ctx.drawImage(bmp,0,0,cw,ch);
    try{ bmp.close&&bmp.close(); }catch(e){}
    const blob=await new Promise(x=>c.toBlob(x,"image/jpeg",0.88));
    if(!blob) throw new Error("rasterize failed");
    return {dataUrl:await fileToDataURL(blob), ext:"jpg"};
  })();
}
function showUploadCard(filename,label,url){
  // Immediate visible confirmation in the Image tab (uploads used to appear
  // only under the figs tab, which looked like "nothing happened").
  try{
    const box=document.createElement("div"); box.className="fig-card"; box.style.width="min(420px,100%)";
    box.innerHTML=`<img alt="uploaded"><small></small><div class="row"></div>`;
    box.querySelector("img").src=url;
    box.querySelector("small").textContent="Uploaded: "+String(label).slice(0,140);
    const row=box.querySelector(".row");
    const mk=(t,fn,pri)=>{ const b=document.createElement("button"); b.className="btn small"+(pri?" primary":""); b.textContent=t; b.onclick=fn; row.appendChild(b); };
    mk("Download "+filename,()=>downloadDataUrl(url,filename));
    mk("Insert figure",()=>{ const moved=insertFigureBlock(filename,String(label).slice(0,80),url); downloadDataUrl(url,filename); $("#mediaModal").hidden=true; toast(moved?"Figure inserted at the end (cursor was outside the document body) + file saved":"Figure inserted + file saved — visible in the preview"); },true);
    $("#imgResult").appendChild(box);
  }catch(e){}
}
// DEVICE UPLOAD: filters to image files, caps at 10, reads each with the fitter above, joins gallery
// plus cache plus an immediate result card, fully offline and privacy-safe. Non-images get a toast,
// never an error. Exposed for testing as BoronTeX dot uploadImages.
function uploadImageFiles(files){
  // Local-device upload: read image file(s), add to the figures gallery +
  // figure cache (persisted on-device like generated figures).
  // Works fully offline and in privacy mode — no network involved.
  const list=[...(files||[])].filter(f=>/^image\//.test(f.type||"")||/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(f.name||""));
  if(!list.length){ setImgStatus("Pick an image file (PNG / JPG / WebP / GIF / SVG)."); toast("Pick an image file (PNG / JPG / WebP / GIF / SVG)"); return Promise.resolve([]); }
  setImgStatus("Reading "+(list.length===1?"image":"images")+"…");
  return (async ()=>{
    const done=[];
    for(const f of list.slice(0,10)){
      if(f.size>25*1024*1024){ setImgStatus("“"+(f.name||"image")+"” is over 25 MB — skipped."); continue; }
      try{
        const r=await downscaleImageFile(f);
        if(!/^data:image\//.test(r.dataUrl)) throw new Error("bad image data");
        const filename="fig-"+nextFigNum()+"."+r.ext;
        addFigure({kind:"upload",dataUrl:r.dataUrl,filename,prompt:"Uploaded "+((f.name||filename).slice(0,80))});
        showUploadCard(filename,f.name||filename,r.dataUrl);
        done.push({filename});
      }catch(e){ setImgStatus("Could not read “"+(f.name||"image")+"”: "+(e.message||e)); }
    }
    if(done.length){
      setImgStatus(done.length===1?"✓ Image ready below — Insert puts it in the document.":"✓ "+done.length+" images ready below — Insert puts them in the document.");
      toast(done.length===1?"Image added — Insert puts it in the document":"Added "+done.length+" images");
    }
    return done;
  })().catch(e=>{ setImgStatus("Upload failed: "+(e.message||e)); return []; });
}
// DIAGRAM RENDER: mermaidReady reports engine state with a go-online-once hint. renderDiagram waits
// briefly for a late CDN, then renders code to SVG or shows the engine error inline. updateDiagStatus
// below keeps the status line honest. HOW TO MODIFY: presets live in DIAG_SAMPLES, wired in mediaBind.
function mermaidReady(){
  if(!window.mermaid){ toast("Diagram engine not loaded — go online once to cache it"); return false; }
  // htmlLabels:false keeps flowcharts as pure SVG <text> so canvas PNG export isn't tainted
  try{ mermaid.initialize({startOnLoad:false,securityLevel:"strict",theme:"default",flowchart:{htmlLabels:false}}); }catch(e){}
  return true;
}
async function renderDiagram(){
  const code=$("#diagCode").value.trim();
  if(!code){ toast("Write or AI-generate diagram code first"); return; }
  if(!window.mermaid){
    if(privacyMode){ $("#diagOut").innerHTML=`<div style="color:#b91c1c;font-size:13px">Privacy mode is on — diagram engine download blocked. Turn privacy off to fetch it once, then it works offline.</div>`; return; }
    // CDN still loading (or offline on first run) — wait briefly instead of failing silently
    $("#diagOut").innerHTML=`<div style="color:var(--muted);font-size:13px">Loading diagram engine…</div>`;
    for(let i=0;i<20 && !window.mermaid;i++) await new Promise(r=>setTimeout(r,500));
  }
  if(!mermaidReady()){
    $("#diagOut").innerHTML=`<div style="color:#b91c1c;font-size:13px">Diagram engine not loaded. Go online once to cache it, then pick the preset again (or press Render).</div>`;
    updateDiagStatus();
    return;
  }
  try{
    const id="tg"+Date.now();
    const out=await mermaid.render(id,code);
    lastDiagSvg=sanitizeSvg(out.svg);
    $("#diagOut").innerHTML=lastDiagSvg;
  }catch(e){ $("#diagOut").innerHTML=`<div style="color:#b91c1c;font-size:13px">Diagram error: `+escapeHtml(String(e.message||e)).slice(0,300)+`</div>`; }
  updateDiagStatus();
}
function updateDiagStatus(){
  try{
    const el=$("#diagStatus"); if(!el) return;
    el.textContent = window.mermaid
      ? "Diagram engine: ready (works offline once cached)"
      : "Diagram engine: not loaded — go online once to cache it, then retry";
  }catch(e){}
}
// AI DIAGRAM: description to Mermaid code via the text plugin, code dropped into the box, rendered
// immediately. Same privacy, offline, and plugin guards as every AI path.
async function aiDiagram(){
  const desc=$("#diagDesc").value.trim()||"a simple 3-step process";
  if(privacyMode){ try{ logEvent("ai","AI diagram request blocked — privacy mode is ON"); }catch(e){} privacyNotice(); return; }
  if(!navigator.onLine){ try{ logEvent("ai","AI diagram request blocked — device is offline"); }catch(e){} toast("AI needs internet"); return; }
  $("#diagAiBtn").disabled=true; $("#diagAiBtn").textContent="Thinking…";
  try{ logEvent("ai","AI diagram request sent"); }catch(e){}
  try{
    const res=await smartGenerateText({instruction:"You are a Mermaid.js v10 expert. Output ONLY one ```mermaid code block (flowchart TD, sequenceDiagram, gantt, pie or mindmap — pick what fits). No explanation. Request: "+desc});
    const txt=String(res.text||res);
    let m=txt.match(/```mermaid\n?([\s\S]*?)```/)||txt.match(/```([\s\S]*?)```/);
    $("#diagCode").value=(m?m[1]:txt).trim();
    try{ $("#diagSampleSel").value=""; }catch(e){} // AI-written code is custom, not a preset
    renderDiagram();
    try{ logEvent("ai","AI diagram code received ("+String(txt).length+" chars)"); }catch(_){}
  }catch(e){ try{ logEvent("ai","AI diagram request failed — network or service error"); }catch(_){} toast("AI diagram failed: "+(e.message||e)); }
  $("#diagAiBtn").disabled=false; $("#diagAiBtn").textContent="Write with AI";
}
// DIAGRAM OUTPUT: svgToPng rasterizes SVG on white at double scale. diagramExport below saves SVG or
// PNG with the iOS-safe saver and a recovery card. diagramInsert converts, galleries, inserts the
// figure block, and downloads the file. PNG taint falls back to SVG with an explanatory toast.
function svgToPng(svgStr,scale){
  return new Promise((resolve,reject)=>{
    const blob=new Blob([svgStr],{type:"image/svg+xml;charset=utf-8"});
    const url=URL.createObjectURL(blob);
    const img=new Image();
    img.onload=()=>{
      try{
        const w=Math.max(400,img.width||960), h=Math.max(300,img.height||640);
        const c=document.createElement("canvas"); c.width=w*(scale||2); c.height=h*(scale||2);
        const ctx=c.getContext("2d"); ctx.fillStyle="#fff"; ctx.fillRect(0,0,c.width,c.height);
        ctx.drawImage(img,0,0,c.width,c.height);
        URL.revokeObjectURL(url); resolve(c.toDataURL("image/png"));
      }catch(e){ URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror=()=>{ URL.revokeObjectURL(url); reject(new Error("rasterize failed")); };
    img.src=url;
  });
}
async function diagramExport(kind){
  if(!lastDiagSvg){ toast("Render the diagram first"); return; }
  const n=figCounter+1;
  if(kind==="svg"){
    const blob=new Blob([lastDiagSvg],{type:"image/svg+xml"});
    const r=await saveFile(blob,"diagram-"+n+".svg");
    if(r&&r.status!=="cancelled"&&r.url) showExportCard({kind:"svg",url:r.url,filename:"diagram-"+n+".svg",bytes:blob.size,svg:lastDiagSvg});
  } else {
    try{
      const dataUrl=await svgToPng(lastDiagSvg,2);
      const blob=dataURLtoBlob(dataUrl);
      const r=await saveFile(blob,"diagram-"+n+".png");
      if(r&&r.status!=="cancelled"&&r.url) showExportCard({kind:"png",url:r.url,filename:"diagram-"+n+".png",bytes:blob.size});
    }catch(e){
      // tainted canvas (foreignObject labels) — fall back to crisp SVG
      const blob=new Blob([lastDiagSvg],{type:"image/svg+xml"});
      const r=await saveFile(blob,"diagram-"+n+".svg");
      if(r&&r.status!=="cancelled"&&r.url) showExportCard({kind:"svg",url:r.url,filename:"diagram-"+n+".svg",bytes:blob.size,svg:lastDiagSvg});
      toast("PNG blocked by browser — SVG saved instead (imports into LaTeX via Inkscape)");
    }
  }
}
async function diagramInsert(){
  if(!lastDiagSvg){ toast("Render the diagram first"); return; }
  try{
    const url=await svgToPng(lastDiagSvg,2);
    const filename="diagram-"+nextFigNum()+".png";
    addFigure({kind:"diagram",dataUrl:url,filename,prompt:($("#diagDesc").value||"diagram").slice(0,80)});
    const moved=insertFigureBlock(filename,($("#diagDesc").value||"Diagram").slice(0,80),url);
    downloadDataUrl(url,filename); $("#mediaModal").hidden=true;
    toast(moved?"Diagram inserted at the end (cursor was outside the document body) + PNG saved":"Diagram inserted + PNG saved — visible in the preview");
  }catch(e){
    const filename="diagram-"+nextFigNum()+".svg";
    const blob=new Blob([lastDiagSvg],{type:"image/svg+xml"});
    const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=filename;
    document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},800);
    const movedSvg=insertFigureBlock(filename,($("#diagDesc").value||"Diagram").slice(0,80));
    $("#mediaModal").hidden=true;
    toast(movedSvg?"PNG blocked — SVG inserted at the end (cursor was outside the body) + downloading":"PNG blocked — SVG inserted + downloading (convert to PDF/PNG for pdflatex)");
  }
}
// AI TIKZ: description to a tikzpicture block via the text plugin into the editable output box.
// renderTikzTab below validates, renders through the cached engine, and shows art or a clear error.
// Copy and Insert-at-cursor buttons sit beside it in the modal.
async function genTikz(){
  const desc=$("#tikzDesc").value.trim()||"a 3-node flowchart";
  if(privacyMode){ try{ logEvent("ai","AI TikZ request blocked — privacy mode is ON"); }catch(e){} $("#tikzOut").textContent="🔒 Privacy mode is on — TikZ generation is disabled."; privacyNotice(); return; }
  if(!navigator.onLine){ try{ logEvent("ai","AI TikZ request blocked — device is offline"); }catch(e){} toast("AI needs internet"); return; }
  $("#tikzGenBtn").disabled=true; $("#tikzOut").textContent="Thinking…";
  try{ logEvent("ai","AI TikZ request sent"); }catch(e){}
  try{
    const res=await smartGenerateText({instruction:"You are a TikZ expert. Output ONLY one ```latex code block containing \\begin{tikzpicture}...\\end{tikzpicture} for: "+desc+". Keep it self-contained (positioning/arrows libs noted in a comment). No explanation."});
    const txt=String(res.text||res);
    const m=txt.match(/```(?:latex)?\n?([\s\S]*?)```/);
    lastTikz=(m?m[1]:txt).trim();
    $("#tikzOut").textContent=lastTikz;
    try{ logEvent("ai","AI TikZ code received ("+String(txt).length+" chars)"); }catch(_){}
  }catch(e){ try{ logEvent("ai","AI TikZ request failed — network or service error"); }catch(_){} $("#tikzOut").textContent="⚠ "+(e.message||e); }
  $("#tikzGenBtn").disabled=false;
}
async function renderTikzTab(){
  const src=$("#tikzOut").textContent.trim();
  if(!src||src==="Your TikZ code will appear here."){ toast("Generate TikZ first (or paste a tikzpicture above)"); return; }
  const box=$("#tikzRenderOut"); box.hidden=false;
  box.innerHTML=`<div style="color:#555;font-size:13px">Loading TikZ engine (one-time download), then rendering…</div>`;
  const btn=$("#tikzRenderBtn"); if(btn) btn.disabled=true;
  try{
    let key=src;
    try{ key=sanitizeTikzSource(src)||src; }catch(e){}
    if(!/\\begin\{(tikzpicture|tikzcd)\}/.test(key)){ box.innerHTML=`<div style="color:#b91c1c;font-size:13px">Nothing renderable found — paste a <code>\\begin{tikzpicture}…\\end{tikzpicture}</code> block (a full standalone preamble is fine; it will be trimmed automatically).</div>`; if(btn) btn.disabled=false; return; }
    // Privacy gate: memory-cached art renders with zero network, but a fresh engine
    // download is blocked — say so plainly instead of the generic offline message.
    if(privacyMode && !tikzSvgCache.has(key)){ box.innerHTML=`<div style="color:#b91c1c;font-size:13px">Privacy mode is on — TikZ engine download blocked. Turn privacy off to fetch it once, then it renders offline.</div>`; if(btn) btn.disabled=false; return; }
    let svg=tikzSvgCache.get(key);
    if(!svg){
      svg=await renderTikzToSvg(src);
      if(svg) tikzSvgCache.set(key,svg);
    }
    if(svg){
      box.innerHTML=sanitizeSvg(svg);
      const s=box.querySelector("svg");
      if(s){ s.style.position="static"; s.style.display="block"; s.style.margin="0 auto"; s.style.maxWidth="100%"; s.style.height="auto"; }
    } else {
      box.innerHTML=`<div style="color:#b91c1c;font-size:13px">TikZ render failed — needs internet for the one-time engine download. The code itself is exact pdflatex; insert it and compile your document normally.</div>`;
    }
  }catch(e){
    box.innerHTML=`<div style="color:#b91c1c;font-size:13px">TikZ render failed (`+escapeHtml(String(e.message||e)).slice(0,120)+`). The code itself is exact pdflatex.</div>`;
  }
  if(btn) btn.disabled=false;
}
// MEDIA WIRING: connects every Media Studio control: Tools popup toggle, modal open and close,
// tab switching, image generate and upload, diagram preset plus render plus export plus insert,
// TikZ generate plus render plus copy plus insert. Preset list and default Flowchart code set here.
function mediaBind(){
  // ribbon Tools button + popup close cross: toggle the left tools popup
  try{
    const side=()=>document.querySelector(".side-col");
    const tgl=()=>{ const s=side(); if(!s) return; s.classList.toggle("mobile-show"); try{ $("#toolsBtn").setAttribute("aria-expanded",String(s.classList.contains("mobile-show"))); }catch(_){} syncMobileBtns(); };
    if($("#toolsBtn")) $("#toolsBtn").onclick=tgl;
    if($("#sideCloseBtn")) $("#sideCloseBtn").onclick=()=>{ const s=side(); if(s) s.classList.remove("mobile-show"); try{ $("#toolsBtn").setAttribute("aria-expanded","false"); }catch(_){} syncMobileBtns(); };
  }catch(e){}
  $("#mediaBtn").onclick=()=>{ $("#mediaModal").hidden=false; renderFigures(); try{ updateDiagStatus(); }catch(e){} };
  $("#mediaCloseBtn").onclick=()=>{ $("#mediaModal").hidden=true; };
  $("#mediaModal").addEventListener("click",(e)=>{ if(e.target.id==="mediaModal") e.target.hidden=true; });
  $$("#mediaTabs .tab").forEach(t=>t.onclick=()=>{
    $$("#mediaTabs .tab").forEach(x=>x.classList.remove("active")); t.classList.add("active");
    ["img","diagram","tikz","figs"].forEach(k=>{ $("#mtab-"+k).hidden = t.dataset.mtab!==k; });
    if(t.dataset.mtab==="figs") renderFigures();
  });
  $("#imgGenBtn").onclick=genImage;
  $("#imgUploadBtn").onclick=()=>$("#imgUploadInput").click();
  $("#imgUploadInput").onchange=(e)=>{ try{ uploadImageFiles(e.target.files); }finally{ e.target.value=""; } };
  $("#diagRenderBtn").onclick=renderDiagram;
  $("#diagAiBtn").onclick=aiDiagram;
  $("#diagSvgBtn").onclick=()=>diagramExport("svg");
  $("#diagPngBtn").onclick=()=>diagramExport("png");
  $("#diagInsBtn").onclick=diagramInsert;
  $("#tikzGenBtn").onclick=genTikz;
  $("#tikzRenderBtn").onclick=renderTikzTab;
  $("#tikzCopyBtn").onclick=()=>{ const t=$("#tikzOut").textContent; if(t&&!/appear here/.test(t)&&navigator.clipboard) navigator.clipboard.writeText(t); toast(t&&!/appear here/.test(t)?"TikZ copied":"Nothing to copy yet"); };
  $("#tikzInsBtn").onclick=()=>{ const t=$("#tikzOut").textContent.trim(); if(!t||/appear here/.test(t)){ toast("Generate TikZ first"); return; } const moved=ensureCursorInBody(); insertAtCursor("\n"+t+"\n"); compileNow(); revealTikzPlaceholder(); setTimeout(()=>revealTikzPlaceholder(),1000); $("#mediaModal").hidden=true; toast(moved?"TikZ inserted at the end (cursor was outside the document body) — rendering…":"TikZ inserted — rendering in preview…"); };
  try{
    const sel=$("#diagSampleSel");
    Object.keys(DIAG_SAMPLES).forEach(k=>{ const o=document.createElement("option"); o.value=k; o.textContent=k; sel.appendChild(o); });
    sel.onchange=()=>{ if(sel.value){ $("#diagCode").value=DIAG_SAMPLES[sel.value]; toast("Preset loaded: "+sel.value); renderDiagram(); } };
    $("#diagCode").value=DIAG_SAMPLES.Flowchart;
    sel.value="Flowchart"; // dropdown shows the preset actually in the box
    // hand-edited code is no longer a pristine preset — show the placeholder again
    $("#diagCode").addEventListener("input",()=>{ try{ sel.value=""; }catch(e){} });
    updateDiagStatus();
  }catch(e){}
}
// ---------- resizable editor / preview panes (Overleaf-style drag divider) ----------
// RESIZABLE PANES: paneSplit reads the saved editor share, applyPaneSplit clamps it between 20 and
// 80 percent on desktop and clears it on narrow screens. initPaneGutter drags with pointer capture,
// double-click resets 50 50, resize re-applies. Editor refreshes after every change so text never smears.
const PANE_KEY="texforge.panesplit";
function paneSplit(){ try{ const v=parseFloat(localStorage.getItem(PANE_KEY)); if(v>0.2&&v<0.8) return v; }catch(e){} return 0.5; }
function applyPaneSplit(f){
  try{
    const lay=document.querySelector(".layout"); if(!lay) return;
    if(window.innerWidth<=1100){ lay.style.gridTemplateColumns=""; return; }
    f=Math.min(0.8,Math.max(0.2,f));
    lay.style.gridTemplateColumns=`minmax(0,${f}fr) 8px minmax(0,${1-f}fr)`;
  }catch(e){}
}
function initPaneGutter(){
  const g=$("#paneGutter"), lay=document.querySelector(".layout");
  if(!g||!lay) return;
  applyPaneSplit(paneSplit());
  window.addEventListener("resize",()=>{
    try{
      if(window.innerWidth>1100){
        document.querySelectorAll(".preview-col.mobile-show").forEach(el=>el.classList.remove("mobile-show"));
        try{ document.querySelector(".layout").classList.remove("preview-open"); }catch(_){}
        try{ syncMobileBtns(); }catch(_){}
        applyPaneSplit(paneSplit());
      }else{
        if(lay) lay.style.gridTemplateColumns="";
      }
    }catch(_){}
  });
  let dragging=false;
  g.addEventListener("pointerdown",(e)=>{
    if(window.innerWidth<=1100) return; // narrow screens use the overlay panel instead
    dragging=true; g.classList.add("drag");
    try{ g.setPointerCapture(e.pointerId); }catch(_){}
    e.preventDefault();
  });
  g.addEventListener("pointermove",(e)=>{
    if(!dragging) return;
    try{
      const r=lay.getBoundingClientRect();
      applyPaneSplit((e.clientX-r.left)/Math.max(1,r.width));
      if(editor) editor.refresh();
    }catch(_){}
  });
  const end=(e)=>{
    if(!dragging) return; dragging=false; g.classList.remove("drag");
    try{
      const r=lay.getBoundingClientRect();
      const f=Math.min(0.8,Math.max(0.2,(e.clientX-r.left)/Math.max(1,r.width)));
      applyPaneSplit(f);
      try{ localStorage.setItem(PANE_KEY,String(f)); }catch(_){}
      if(editor) editor.refresh();
    }catch(_){}
  };
  g.addEventListener("pointerup",end);
  g.addEventListener("pointercancel",end);
  g.addEventListener("dblclick",()=>{
    applyPaneSplit(0.5);
    try{ localStorage.setItem(PANE_KEY,"0.5"); }catch(_){}
    if(editor) editor.refresh();
    toast("Panes reset 50 / 50");
  });
}
// ---------- narrow-screen overlay panels (9:16 portrait etc.): Tools / Preview ----------
// The mobile-bar sits ABOVE the fixed overlays (z-index), so its toggle buttons
// always stay tappable: Preview is a true two-way toggle back to the code view.
// NARROW SCREENS: syncMobileBtns highlights the Tools and Preview toggle buttons. toggleMobile below
// opens the matching overlay (preview also recompiles on open). The mobile bar sits above overlays
// so Preview is a true two-way toggle back to code. Esc closes everything.
function syncMobileBtns(){
  try{
    const s=document.querySelector(".side-col").classList.contains("mobile-show");
    document.getElementById("toolsToggleBtn").classList.toggle("on",!!s);
  }catch(e){}
  try{
    const p=document.querySelector(".preview-col").classList.contains("mobile-show");
    document.getElementById("prevToggleBtn").classList.toggle("on",!!p);
  }catch(e){}
}
function toggleMobile(which){
  try{
    const lay=document.querySelector(".layout");
    if(which==="preview"){
      const p=document.querySelector(".preview-col");
      p.classList.toggle("mobile-show");
      const on=p.classList.contains("mobile-show");
      if(lay) lay.classList.toggle("preview-open",on);
      if(on) compileNow();
      if(editor) setTimeout(()=>{ try{ editor.refresh(); }catch(e){} },50);
    }else{
      const s=document.querySelector(".side-col");
      s.classList.toggle("mobile-show");
      if(s.classList.contains("mobile-show")){
        // drop the tools popup below the (possibly wrapped) top bars
        try{
          const top=document.querySelector(".topbar").getBoundingClientRect().height
            +document.querySelector(".mobile-bar").getBoundingClientRect().height;
          s.style.top=top+"px";
        }catch(e){}
      }
    }
  }catch(e){}
  syncMobileBtns();
}
// ---------- hidden telemetry viewer (7 clicks on the topbar logo) ----------
// Opens a local-only modal with the full raw telemetry JSON: document text, lint
// issues, session/app logs, console lines, page errors, settings, engine flags.
// Nothing is uploaded — Copy/Download just writes the JSON to clipboard/disk.
// HOW TO MODIFY: to add a field, extend collectTelemetry() only; textContent is
// used for the dump so raw document text can never execute.
let logoClickCount=0, logoClickTimer=null;
function handleLogoTelemetryClick(){
  try{
    logoClickCount++;
    clearTimeout(logoClickTimer);
    logoClickTimer=setTimeout(function(){ logoClickCount=0; },2500);
    if(logoClickCount>=7){ logoClickCount=0; openTelemetry(); }
  }catch(e){ logoClickCount=0; }
}
function telemetryLs(key){
  try{
    const v=localStorage.getItem(key);
    return {present:v!=null,bytes:(v||"").length};
  }catch(e){ return {present:false,bytes:0,error:String(e&&e.message||e)}; }
}
function collectTelemetry(){
  const out={};
  try{
    const now=new Date();
    let code=""; try{ code=getCode(); }catch(e){}
    let issues=[]; try{ issues=lint(code); }catch(e){}
    let cursor=null; try{
      if(editor){ const c=editor.getDoc().getCursor(); cursor={backend:"codemirror",line:c.line,ch:c.ch}; }
      else { const ta=$("#texInput"); cursor={backend:"textarea",pos:ta?(ta.selectionStart||0):0}; }
    }catch(e){}
    let storedDoc=""; try{ storedDoc=localStorage.getItem(LS_KEY)||""; }catch(e){}
    let storedMeta=null; try{ storedMeta=JSON.parse(localStorage.getItem(LS_META)||"{}"); }catch(e){}
    const includeFullImg=!!($("#telemetryFullImgChk")&&$("#telemetryFullImgChk").checked);
    const figCacheList=[];
    try{
      figCache.forEach(function(v,k){
        const s=String(v||"");
        const row={key:k,bytes:s.length,prefix:s.slice(0,120)};
        if(includeFullImg) row.dataUrl=s;
        figCacheList.push(row);
      });
    }catch(e){}
    const galleryList=[];
    try{
      figures.forEach(function(f){
        const s=String((f&&f.dataUrl)||"");
        const row={filename:f&&f.filename,kind:f&&f.kind,prompt:(f&&f.prompt)||"",bytes:s.length,prefix:s.slice(0,120)};
        if(includeFullImg) row.dataUrl=s;
        galleryList.push(row);
      });
    }catch(e){}
    let conn=null; try{ const c=navigator.connection||navigator.mozConnection||navigator.webkitConnection; if(c) conn={effectiveType:c.effectiveType,downlink:c.downlink,rtt:c.rtt,saveData:c.saveData}; }catch(e){}
    let mem=null; try{ if(performance&&performance.memory) mem={usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize,jsHeapSizeLimit:performance.memory.jsHeapSizeLimit}; }catch(e){}
    let dictCount=0; try{ dictCount=JSON.parse(localStorage.getItem(DICT_KEY)||"[]").length; }catch(e){}
    out.exportedAt=now.toISOString();
    out.bootAt=TELEMETRY.bootAt;
    try{ out.uptimeMs=Date.now()-new Date(TELEMETRY.bootAt).getTime(); }catch(e){ out.uptimeMs=null; }
    out.app={name:"BoronTeX",generatorName:null,href:"",hashBytes:0};
    try{ out.app.generatorName=window.generatorName||null; }catch(e){}
    try{ out.app.href=location.href.slice(0,500); }catch(e){}
    try{ out.app.hashBytes=(location.hash||"").length; }catch(e){}
    out.environment={
      userAgent:null,platform:null,language:null,languages:null,
      onLine:null,privacyMode:privacyMode,theme:currentTheme,
      viewport:null,hardwareConcurrency:null,deviceMemory:null,
      maxTouchPoints:null,connection:conn,reducedMotion:null
    };
    try{ out.environment.userAgent=navigator.userAgent; }catch(e){}
    try{ out.environment.platform=navigator.platform; }catch(e){}
    try{ out.environment.language=navigator.language; }catch(e){}
    try{ out.environment.languages=navigator.languages; }catch(e){}
    try{ out.environment.onLine=navigator.onLine; }catch(e){}
    try{ out.environment.viewport={w:window.innerWidth,h:window.innerHeight,dpr:window.devicePixelRatio||1}; }catch(e){}
    try{ out.environment.hardwareConcurrency=navigator.hardwareConcurrency||null; }catch(e){}
    try{ out.environment.deviceMemory=navigator.deviceMemory||null; }catch(e){}
    try{ out.environment.maxTouchPoints=navigator.maxTouchPoints||0; }catch(e){}
    try{ out.environment.reducedMotion=matchMedia("(prefers-reduced-motion: reduce)").matches; }catch(e){}
    out.document={filename:null,length:code.length,lines:code?code.split("\n").length:0,raw:code};
    try{ out.document.filename=$("#fileNameInput")?$("#fileNameInput").value:""; }catch(e){}
    out.compile={
      lastCompileMs:lastCompileMs,isCompiling:isCompiling,autoCompile:autoCompile,
      previewZoom:previewZoom,issues:issues,lastIssuesSig:lastIssuesSig,
      history:TELEMETRY.compiles.slice()
    };
    try{
      const pill=$("#compileStateEl");
      out.compile.statusPill=pill?{text:pill.textContent,cls:pill.className}:"";
    }catch(e){}
    out.editor={cursor:cursor,fontSize:null,autoChecked:null,spellChecked:null};
    try{ out.editor.fontSize=$("#fontSel")?$("#fontSel").value:null; }catch(e){}
    try{ out.editor.autoChecked=$("#autoChk")?$("#autoChk").checked:null; }catch(e){}
    try{ out.editor.spellChecked=$("#spellChk")?$("#spellChk").checked:null; }catch(e){}
    out.spell={on:spellOn,dictLoaded:!!dictSet,dictSource:(spellState.source||"none"),typos:spellState.words||[],checked:spellState.checked,customDictCount:dictCount};
    out.previewTab="unknown";
    try{
      const a=document.querySelector('.preview-tabs .tab.active');
      out.previewTab=a?a.dataset.tab:"unknown";
    }catch(e){}
    out.figures={cache:figCacheList,gallery:galleryList,counter:figCounter};
    out.tikz={sources:(lastTikzSources||[]).length,cacheKeys:tikzSvgCache.size,crashedAt:window.__boronTikzCrashedAt||0};
    out.diagrams={lastDiagSvgBytes:(lastDiagSvg||"").length,lastTikzChars:(lastTikz||"").length};
    out.ai={history:aiHistory.slice(),mode:null,provider:null};
    try{ out.ai.mode=$("#aiModeSel")?$("#aiModeSel").value:null; }catch(e){}
    try{ out.ai.provider=aiProviderName(); }catch(e){}
    out.logs={appLog:appLog.slice(),console:TELEMETRY.console.slice(),errors:TELEMETRY.errors.slice()};
    out.storage={
      doc:{bytes:telemetryLs(LS_KEY).bytes,present:telemetryLs(LS_KEY).present,matchesCurrent:null,storedRaw:storedDoc},
      meta:storedMeta,metaRawBytes:telemetryLs(LS_META).bytes,
      theme:telemetryLs(THEME_KEY),privacy:telemetryLs(PRIV_KEY),
      paneSplit:telemetryLs(PANE_KEY),collapsed:telemetryLs(COLL_KEY),
      spell:telemetryLs(SPELL_KEY),dict:telemetryLs(DICT_KEY),
      figCounter:telemetryLs("texforge.figcounter")
    };
    try{ out.storage.doc.matchesCurrent=(storedDoc===code); }catch(e){}
    out.engines={
      codeMirror:!!window.CodeMirror,latexjs:!!window.latexjs,katex:!!window.katex,
      renderMathInElement:!!window.renderMathInElement,html2pdf:!!window.html2pdf,
      mermaid:!!window.mermaid,lzString:!!window.LZString,
      tikzCrashGuard:!!window.__boronTikzGuard
    };
    out.performance={memory:mem};
    out.note="Local-only raw dump. Document text, AI history, and logs are included in full; image bytes are summarized unless the full-image box is ticked. Never uploaded.";
  }catch(e){
    out.collectError=String(e&&e.message||e);
  }
  return out;
}
function renderTelemetry(){
  try{
    const data=collectTelemetry();
    let json=""; try{ json=JSON.stringify(data,null,2); }catch(e){ json='{"error":"stringify failed: '+String(e&&e.message||e)+'"}'; }
    const pre=$("#telemetryPre");
    if(pre) pre.textContent=json;
    const sum=$("#telemetrySummary");
    if(sum){
      let brief="";
      try{
        brief="Exported "+data.exportedAt+" · doc "+data.document.length+" chars / "+data.document.lines+" lines · lint "+data.compile.issues.length+" issue(s), last compile "+data.compile.lastCompileMs+" ms · session log "+data.logs.appLog.length+" · console "+data.logs.console.length+" · errors "+data.logs.errors.length+" · figures "+data.figures.cache.length+" cached / "+data.figures.gallery.length+" in gallery · privacy "+(data.environment.privacyMode?"ON":"OFF")+" · "+(data.environment.onLine?"online":"offline");
      }catch(e){ brief="Exported "+(data.exportedAt||""); }
      sum.textContent=brief+" — select the text below, or use Copy / Download.";
    }
    return data;
  }catch(e){
    try{ $("#telemetryPre").textContent="Telemetry failed: "+(e.message||e); }catch(_){}
    return null;
  }
}
function openTelemetry(){
  try{
    const m=$("#telemetryModal"); if(!m) return;
    m.hidden=false;
    renderTelemetry();
  }catch(e){ try{ toast("Telemetry failed: "+(e.message||e)); }catch(_){} }
}
function closeTelemetry(){
  try{ const m=$("#telemetryModal"); if(m) m.hidden=true; }catch(e){}
}
function copyTelemetry(){
  try{
    const t=$("#telemetryPre")?$("#telemetryPre").textContent:"";
    if(!t){ toast("Nothing to copy yet"); return; }
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(t).then(function(){ toast("Telemetry copied ("+t.length+" chars)"); },function(){ toast("Copy failed — select the text manually"); });
    } else {
      const ta=document.createElement("textarea"); ta.value=t; document.body.appendChild(ta); ta.select();
      try{ document.execCommand("copy"); toast("Telemetry copied ("+t.length+" chars)"); }catch(e){ toast("Copy failed — select the text manually"); }
      ta.remove();
    }
  }catch(e){ try{ toast("Copy failed: "+(e.message||e)); }catch(_){} }
}
function downloadTelemetry(){
  try{
    const t=$("#telemetryPre")?$("#telemetryPre").textContent:"";
    if(!t){ toast("Nothing to download yet"); return; }
    const d=new Date(), p=function(n){ return String(n).padStart(2,"0"); };
    downloadText(t,"borontex-telemetry-"+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+"-"+p(d.getHours())+p(d.getMinutes())+p(d.getSeconds())+".json","application/json");
  }catch(e){ try{ toast("Download failed: "+(e.message||e)); }catch(_){} }
}
// PUBLIC API: the only globals the HTML and tests may touch. window dot TeXForge below is the old
// name kept for bookmarks. HOW TO MODIFY: expose new functions here instead of new globals.
// _test exposes pure internals (no secrets, no network) so the QA suite in src/tools/qa can
// unit-test them; it changes no runtime behavior.
window.BoronTeX={getCode,setCode,compileNow,exportPDF,askAI,loadTemplate,togglePrivacy,openAI,toggleMobile,downloadLog:downloadAppLog,isPrivacy:()=>privacyMode,cacheFigure:(f,d)=>figCachePut(f,d),uploadImages:uploadImageFiles,addWord:addDictWord,sanitizeSvg,openTelemetry:openTelemetry,collectTelemetry:collectTelemetry,directText:directText,directImageDataUrl:directImageDataUrl,smartGenerateText:smartGenerateText,smartGenerateImage:smartGenerateImage,testAIConnection:testAIConnection,_test:{lint:lint,smartTexToHtml:smartTexToHtml,escapeHtml:escapeHtml,sanitizeSvg:sanitizeSvg,figKey:figKey,figLabel:figLabel,figureSnippet:figureSnippet,stripPreamble:stripPreamble,defaultDoc:defaultDoc,renderBot:renderBot,extractLatex:extractLatex,splitInstruction:splitInstruction,chatMessages:chatMessages,sanitizeTikzSource:sanitizeTikzSource,telemetryText:telemetryText,ensureCursorInBody:ensureCursorInBody,maskLine:maskLine,spellLineWords:spellLineWords,spellOk:spellOk,extOfFile:extOfFile,getCustomAI:getCustomAI,customChatUrl:customChatUrl,freeTextErr:freeTextErr,freeImageErr:freeImageErr,freeTextUsable:freeTextUsable,proxyAllowed:proxyAllowed,diagRendered:()=>{try{return !!lastDiagSvg;}catch(e){return false;}}}};
window.TeXForge=window.BoronTeX; // legacy alias (older inline handlers / bookmarks)
// ---------- collapsible sidebar cards (tools + quick insert) ----------
const COLL_KEY="texforge.collapsed";
function getCollapsed(){ try{ return JSON.parse(localStorage.getItem(COLL_KEY)||"{}"); }catch(e){ return {}; } }
// COLLAPSIBLE CARDS: click or Enter on a card header toggles it, state persists per card, ignored
// clicks on inner controls, Esc closes side overlays. HOW TO MODIFY: call with card id plus storage key.
function makeCollapsible(cardId,key,defaultCollapsed){
  const card=document.getElementById(cardId); if(!card) return;
  const head=card.querySelector(".card-head"); if(!head) return;
  head.classList.add("toggleable");
  const st=getCollapsed();
  const collapsed = (st[key]!==undefined) ? !!st[key] : !!defaultCollapsed;
  card.classList.toggle("collapsed",collapsed);
  head.setAttribute("aria-expanded",String(!collapsed));
  const toggle=()=>{
    const now=!card.classList.contains("collapsed");
    card.classList.toggle("collapsed",now);
    head.setAttribute("aria-expanded",String(!now));
    try{ const s=getCollapsed(); s[key]=now; localStorage.setItem(COLL_KEY,JSON.stringify(s)); }catch(e){}
  };
  head.addEventListener("click",(e)=>{
    if(e.target.closest(".tabs,button,input,select,label,a,textarea")) return;
    toggle();
  });
  head.addEventListener("keydown",(e)=>{
    if(e.key==="Enter"||e.key===" "){ e.preventDefault(); toggle(); }
  });
  // Escape closes sidebar/preview overlays
  if(!window.__texForgeEsc){
    window.__texForgeEsc=true;
    document.addEventListener("keydown",(e)=>{
      if(e.key!=="Escape") return;
      try{ const cm=$("#confirmModal"); if(cm&&!cm.hidden){ closeConfirm(false); return; } }catch(_){}
      let changed=false;
      document.querySelectorAll(".side-col.mobile-show,.preview-col.mobile-show").forEach(el=>{ el.classList.remove("mobile-show"); changed=true; });
      try{ document.querySelector(".layout").classList.remove("preview-open"); }catch(e){}
      if(changed){ try{ syncMobileBtns(); }catch(_){} toast("Panel closed"); }
    });
  }
}
})();
