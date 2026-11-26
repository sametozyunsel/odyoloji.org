(function(){
  try{
    if(navigator.webdriver)return;
    var sid=Math.random().toString(36).slice(2)+Date.now().toString(36),vid;
    try{vid=localStorage.getItem('_vid');if(!vid){vid=Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem('_vid',vid)}}catch(e){vid=sid}
    var t0=Date.now(),sent=false,url='track.php';
    function send(o){
      var d=JSON.stringify(o);
      try{if(navigator.sendBeacon&&navigator.sendBeacon(url,new Blob([d],{type:'text/plain'})))return}catch(e){}
      try{fetch(url,{method:'POST',body:d,keepalive:true,headers:{'Content-Type':'text/plain'}})}catch(e){}
    }
    send({t:'in',sid:sid,vid:vid,p:location.pathname,r:document.referrer||'',w:screen.width});
    function out(){
      if(sent)return;sent=true;
      send({t:'out',sid:sid,d:Math.round((Date.now()-t0)/1000)});
    }
    addEventListener('pagehide',out);
    document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden')out()});
  }catch(e){}
})();
