self.addEventListener('push',event=>{
  let message;
  try{message=event.data.json();}catch{message={};}
  event.waitUntil(self.registration.showNotification('Gatherly',{
    body:typeof message.body==='string'?message.body:'Open Gatherly for an update.',
    icon:'/gatherly-icon.png',data:{url:'/reminders'},
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const url=new URL('/reminders',self.location.origin).href;
    for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true})){
      if(client.url.startsWith(self.location.origin+'/')){await client.navigate(url);await client.focus();return;}
    }
    await self.clients.openWindow(url);
  })());
});
