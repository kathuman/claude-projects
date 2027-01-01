'use strict';
/* The About page: points the download button at the newest Android release. */
fetch('https://api.github.com/repos/kathuman/claude-projects/releases?per_page=100').then(r=>r.json()).then(j=>{
  const l=RadioCore.latest(j);if(l){const a=document.getElementById('apk');a.href=l.url;a.textContent={es:'Descargar la app para Android, versión ',da:'Hent Android-appen, version '}[document.documentElement.lang]||'Download the Android app, version ';a.textContent+=l.version}}).catch(()=>{});   // otherwise the link leads to the list of releases
