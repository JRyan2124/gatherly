import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import sharp from 'sharp';
import encoder from '@ffmpeg-installer/ffmpeg';
import {layout} from './server.mjs';
import {e} from './event-tools.mjs';

const run=promisify(execFile);
export async function renderRecap(images,{width=720,height=1280,seconds=2}={}){
  if(images.length<1||images.length>6)throw Error('Select 1–6 photos.');
  const folder=await mkdtemp(join(tmpdir(),'gatherly-recap-'));
  try{
    for(const [i,image] of images.entries()){
      await sharp(image,{limitInputPixels:30000000}).resize(width,height,{fit:'contain',background:'#132c23'})
        .jpeg({quality:85}).toFile(join(folder,'frame-'+i+'.jpg'));
    }
    const out=join(folder,'recap.mp4');
    await run(process.env.GATHERLY_FFMPEG||encoder.path,[
      '-hide_banner','-loglevel','error','-threads','2','-framerate','1/'+seconds,'-start_number','0',
      '-i',join(folder,'frame-%d.jpg'),'-vf','fps=24','-c:v','libx264','-pix_fmt','yuv420p',
      '-movflags','+faststart','-an','-y',out,
    ],{windowsHide:true,timeout:45000,maxBuffer:32768});
    return await readFile(out);
    }finally{
    const names=['recap.mp4',...images.map((_,i)=>'frame-'+i+'.jpg')];
    await Promise.all(names.map(name=>unlink(join(folder,name)).catch(error=>{
      if(error.code!=='ENOENT')throw error;
    })));
    await rmdir(folder);
  }
}

const active=new Map();
export function recapJob(owner,id){
  const job=active.get(id);
  return job?.owner===owner?job:null;
}
export function startRecap(owner,selected,loadImages){
  const t=Date.now();
  for(const [id,job] of active)if(job.expires<t&&job.status!=='Rendering')active.delete(id);
  if([...active.values()].filter(job=>job.status==='Rendering').length>=2||active.size>=8)return null;
  const job={id:randomUUID(),owner,selected,status:'Rendering',expires:t+15*60000,bytes:null};
  active.set(job.id,job);
  void (async()=>{
    try{job.bytes=await renderRecap(await loadImages());job.status='Ready';}
    catch{job.status='Failed';}
  })();
  const expiry=setTimeout(()=>active.delete(job.id),15*60000);
  expiry.unref();
  return job.id;
}
export function recapPage(eligible,own,job,saved){
  const allowed=new Set(eligible.map(x=>x.id));
  return layout('Recap Studio',`<section class="hero"><h1>Recap Studio</h1><p>Create a vertical MP4 from up to six photos approved for recaps.</p></section>
    ${saved?'<p role="status">Recap permission saved.</p>':''}
    ${job?`<section class="card"><h2>Render status</h2><p role="status">${e(job.status)}</p>
      ${job.status==='Ready'?`<a class="button" href="/recap/download?id=${job.id}">Download MP4</a>`:
        job.status==='Rendering'?`<a href="/recap?id=${job.id}">Check progress</a>`:'<p>Try again with fewer photos.</p>'}
      <p>Downloads expire after 15 minutes or when the local server restarts.</p></section>`:''}
    <section class="card"><h2>Build recap</h2>${eligible.length?`<form method="post" action="/recap/render">
      <div class="venue-grid">${eligible.map(x=>`<label class="venue-option"><img alt="${e(x.caption||'Gallery photo')}" loading="lazy" src="/gallery/image?id=${x.id}">
        <span class="option-body vote-choice"><input type="checkbox" name="photo" value="${x.id}"> ${e(x.caption||'Select photo')}</span></label>`).join('')}</div>
      <small>Photos play in upload order. Only photos whose owners allow recap use are listed.</small><button>Render recap</button></form>`:
      '<p>No photos are approved for recaps yet.</p>'}</section>
    <section class="card"><h2>My photo permissions</h2>${own.map(x=>`<form class="idea" method="post" action="/recap/consent">
      <strong>${e(x.caption||'Untitled photo')}</strong><p>${allowed.has(x.id)?'Recap use allowed':'Recap use disabled'}</p>
      <input type="hidden" name="target" value="${x.id}"><button class="quiet" name="allowed" value="${allowed.has(x.id)?'false':'true'}">
      ${allowed.has(x.id)?'Withdraw recap permission':'Allow members to include this photo'}</button></form>`).join('')||
      '<p><a href="/gallery">Share a photo first</a> to manage its recap permission.</p>'}</section>`,'app',true);
}

