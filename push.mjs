import {createHash,randomBytes} from 'node:crypto';
import * as webpush from 'web-push';

export function pushEndpoint(value){
  try{
    const u=new URL(value);
    return value.length<=2048&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname!=='/'&&
      (['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)||
       /^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname));
  }catch{return false;}
}
export function pushPayload(type){
  const body=type==='outing'?'Your outing is coming up. Open Gatherly for details.':
    type==='test'?'Notifications are working on this device.':'There is a new announcement in Gatherly.';
  return JSON.stringify({title:'Gatherly',body,url:'/reminders'});
}
export function makePushConfig(){
  const vapid=webpush.generateVAPIDKeys(), secret=randomBytes(32).toString('hex');
  return {publicKey:vapid.publicKey,privateKey:vapid.privateKey,secret,hash:createHash('sha256').update(secret).digest('hex')};
}
export function startPushWorker(rpc,config){
  if(!config.publicKey||!config.privateKey||!config.secret)return;
  let active=false;
  async function tick(){
    if(active)return;
    active=true;
    try{
      const jobs=await rpc('push_claim',undefined,{secret:config.secret});
      await Promise.allSettled(jobs.map(async j=>{
        let result='Failed';
        if(pushEndpoint(j.endpoint)){
          try{
            await webpush.sendNotification({endpoint:j.endpoint,keys:{p256dh:j.p256dh,auth:j.auth}},pushPayload(j.type),{
              vapidDetails:{subject:config.subject,publicKey:config.publicKey,privateKey:config.privateKey},TTL:1800,timeout:12000,
            });
            result='Sent';
          }catch(error){
            result=[404,410].includes(error.statusCode)?'Gone':!error.statusCode||error.statusCode===429||error.statusCode>=500?'Retry':'Failed';
          }
        }
        await rpc('push_finish',undefined,{secret:config.secret,job:j.id,ticket:j.lease,result});
      }));
    }catch(error){
      console.error('Push queue unavailable:',error.message);
    }finally{active=false;}
  }
  setInterval(tick,15000).unref();
  void tick();
}

