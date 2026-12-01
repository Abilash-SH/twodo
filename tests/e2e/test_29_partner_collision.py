"""Real GLB Find collision regression: 100 portrait samples at 33 ms, plus landscape.
Run test 1 first. Synthetic clock sampling is not measured physical iPhone frame rate.
"""
import asyncio,os,json,math
from pathlib import Path
from datetime import datetime,timezone,timedelta
from playwright.async_api import async_playwright
MODE='after';ROOT=Path(os.environ.get('COLLISION_SHOTS','/tmp/twodo-collision-'+MODE));ROOT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--enable-unsafe-swiftshader'])
  ctx=await b.new_context(storage_state={**json.load(open('/tmp/twodo-A.json')), 'origins':[{**o,'origin':os.environ.get('COLLISION_URL','http://localhost:8003/').rstrip('/')} for o in json.load(open('/tmp/twodo-A.json'))['origins']]},viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='no-preference',device_scale_factor=1,service_workers='block',bypass_csp=True,timezone_id='Asia/Kolkata')
  q=await ctx.new_page();errors=[];q.on('pageerror',lambda e:errors.append(str(e)))
  await q.clock.install(time=datetime(2026,11,30,6,30,tzinfo=timezone.utc))
  await q.goto(os.environ.get('COLLISION_URL','http://localhost:8003/'));await q.locator('.world-enter').click();await q.locator('.world-canvas[data-ready="yes"]').wait_for(timeout=90000)
  await q.wait_for_function("()=>document.querySelector('.world-canvas').dataset.peer==='resting'")
  await q.locator('.explore-partner').click()
  now=await q.evaluate('Date.now()');await q.clock.pause_at(datetime.fromtimestamp((now+50)/1000,timezone.utc))
  samples=[]
  for i in range(100):
   await q.clock.run_for(33)
   if i%20==0:print('sample',i,flush=True)
   samples.append(await q.locator('.world-canvas').evaluate('(e)=>({t:Date.now(),...e.dataset})'))
  # Match the camera bearing through the actual look control before taking the comparison shot.
  cdp=await ctx.new_cdp_session(q)
  for _ in range(8):
   yaw=float(await q.locator('.world-canvas').get_attribute('data-camera-yaw'))
   if abs(yaw)<.002:break
   dx=max(-170,min(60,yaw/.006))
   await cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':300,'y':300,'id':1}]})
   await cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':300+dx,'y':300,'id':1}]})
   await cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});await q.clock.run_for(66)
  await q.screenshot(path=ROOT/'find-portrait.png',animations='disabled',timeout=15000)
  frame=int(await q.locator('.world-canvas').get_attribute('data-frames'))
  await q.set_viewport_size({'width':844,'height':390});await q.clock.run_for(100)
  await q.wait_for_function("n=>{const c=document.querySelector('.world-canvas');return +c.dataset.frames>n && +c.dataset.frameWidth===844&&+c.dataset.frameHeight===390}",arg=frame)
  await q.screenshot(path=ROOT/'find-landscape.png',animations='disabled',timeout=15000)
  r=1.43
  for s in samples:s['distance']=math.hypot(float(s['x'])-float(s['peerX']),float(s['z'])-float(s['peerZ']))
  result={'case':'resting Find','expect':MODE,'sample_step_ms':33,'required_separation':r,'minimum_separation':min(s['distance'] for s in samples),'final':samples[-1],'samples':samples,'errors':errors}
  (ROOT/'motion.json').write_text(json.dumps(result,indent=2)+'\n')
  assert result['minimum_separation']>=r-.003,result['minimum_separation']
  assert result['samples'][-1]['peerVisible']=='true'
  assert 1.43<=result['samples'][-1]['distance']<1.8, 'Find reaches safe stand-off'
  assert not errors,errors
  print(MODE,'Find minimum separation',result['minimum_separation'],'required',r,flush=True)
  await b.close()
asyncio.run(main())
