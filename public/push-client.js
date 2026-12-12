const panel=document.querySelector('[data-push-key]');
if(panel){
  const status=panel.querySelector('[role="status"]');
  const controls=[...panel.querySelectorAll('button')];
  function bytes(s){
    const raw=atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'='));
    return Uint8Array.from(raw,ch=>ch.charCodeAt(0));
  }
  async function call(action,subscription){
    const json=subscription.toJSON();
    const body=new URLSearchParams({action,endpoint:json.endpoint,p256dh:json.keys?.p256dh??'',auth:json.keys?.auth??''});
    const response=await fetch('/push/device',{method:'POST',body});
    if(!response.ok)throw Error('Could not update notifications. Sign in again or retry.');
  }
  if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window)){
    for(const button of controls)button.disabled=true;
    status.textContent='This browser does not offer Web Push here. On iPhone, try opening the installed Home Screen app.';
  }else for(const button of controls)button.addEventListener('click',async()=>{
    for(const item of controls)item.disabled=true;
    try{
      const action=button.dataset.pushAction;
      if(action==='enable'&&await Notification.requestPermission()!=='granted')throw Error('Notifications were not allowed on this device.');
      const reg=await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      let sub=await reg.pushManager.getSubscription();
      if(action==='enable'){
        sub??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(panel.dataset.pushKey)});
        await call(action,sub);
        status.textContent='Notifications enabled for this device.';
      }else if(sub){
        await call(action,sub);
        if(action==='disable')await sub.unsubscribe();
        status.textContent=action==='test'?'Test notification queued.':'Notifications disabled for this device.';
      }else status.textContent='Enable notifications on this device first.';
    }catch(error){status.textContent=error.message;}
    finally{for(const item of controls)item.disabled=false;}
  });
}
