// Explicit, opt-in macOS integration check. Never connect to an existing workspace.
import assert from 'node:assert/strict'
import {spawn, execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {isAbsolute, join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'

const zipPath = process.argv[2]
const {AIDES_COMPONENT_CLI:cli, AIDES_DEBUG_SERVER:server} = process.env
assert.ok(zipPath && cli && server && isAbsolute(cli) && isAbsolute(server))
const checked = JSON.parse(execFileSync(process.execPath, [cli,'verify',zipPath,zipPath+'.sha256','--json']))
assert.equal(checked.id, 'log-viewer')
const zip = readFileSync(zipPath).toString('base64')
const id = () => randomUUID().toUpperCase()
const probe = createServer().listen(0, '127.0.0.1')
await once(probe, 'listening')
const {port} = probe.address()
probe.close()
await once(probe, 'close')
const root = realpathSync(mkdtempSync(join(tmpdir(), 'local-logs-')))
const data = join(root,'workspace')
const env = {PATH:'/usr/bin:/bin:/usr/sbin:/sbin', HOME:root, TMPDIR:root, AIDES_DATA_DIR:data,
  AIDES_TEST_COMPONENT_ROOT:data, AIDES_MODEL_CACHE_DIR:join(root,'models'), AIDES_HOST:'127.0.0.1', AIDES_PORT:String(port)}
const run = (cmd,...args) => execFileSync(cmd,args,{cwd:root,env,encoding:'utf8'}).trim()
const child = spawn(server,['serve'],{cwd:root,env,stdio:'ignore'})
const exited = once(child,'exit')
let token
async function call(endpoint, body) {
  const response = await fetch('http://127.0.0.1:' + port + '/api/v1/' + endpoint, {
    method:body ? 'POST' : 'GET', body:JSON.stringify(body), redirect:'error', signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/json', ...(token ? {Authorization:'Bearer ' + token} : {})}
  })
  assert.ok(response.ok, (body?.action ?? endpoint) + ' returned ' + response.status)
  return response.json()
}
const pair = name => call('pair',{name,code:run(server,'invite')})
const area = id()
const api = (action,params) => call('components/manage',{action,...(['catalog','bind','invoke','page'].includes(action) ? {hostCapabilities:{file:1,chatSummary:1}} : {}),...params})
const catalog = () => api('catalog',{area,localeCapability:3})
const edit = async (action,params) => api(action,{revision:(await catalog()).revision,...params})
const denied = async (name,task) => {
  await assert.rejects(task, /returned (400|403|409|422|denied|conflict|invalid|unavailable|limit)/)
  console.log('blocked',name)
}
try {
  for (let n=0; ; n++) {
    assert.ok(child.pid && child.exitCode === null && n<100, 'Cannot start isolated debug host')
    if (await call('health').then(v => v.status === 'ok', () => false)) break
    await delay(100)
  }
  const owner = await pair('Synthetic host')
  token = owner.token
  await call('areas',{id:area,name:'Build',icon:'book'})
  const {workspaceID,installations} = await catalog()
  assert.ok(workspaceID && installations.length===0)
  const localProof = run(server,'desktop-proof',workspaceID,owner.deviceID)
  const registered = await call('device-files',{workspace:workspaceID,action:'register',localProof,
    profile:{id:owner.deviceID,enabled:true,alias:'Synthetic',version:1,lastSeen:new Date().toISOString()}})
  assert.equal(registered.board.host,owner.deviceID)
  const {installation,generation} = await edit('install',{zip})
  await edit('join',{workspaceID,installation,generation,area})
  const folder = join(root,'logs')
  const grants = join(data,'Context')
  const file = join(folder,'build.log')
  for (const dir of [folder,grants]) mkdirSync(dir,{recursive:true,mode:0o700})
  // Simulate the native picker in this disposable workspace only.
  const stamp = path => run('/usr/bin/python3','-c',[
    'import os,sys', 's=os.stat(sys.argv[1])',
    'print(":".join(map(str,[s.st_dev,s.st_ino,s.st_gen,s.st_size,*divmod(s.st_mtime_ns,10**9),*divmod(s.st_ctime_ns,10**9)])))'
  ].join('\n'),path)
  async function bind(kind,entry,props) {
    await edit('bind',{binding:{kind,entry,installation,area,enabled:true,...props}})
    const row = (await catalog()).bindings.find(b => b.kind===kind && b.entry===entry)
    assert.ok(row)
    return row
  }
  async function select(single) {
    const pin = {root:pathToFileURL(folder+'/').href,identity:stamp(folder).split(':').slice(0,3).join(':'),size:0}
    if (single) {
      const version = stamp(file)
      Object.assign(pin,{version,name:'build.log',size:Number(version.split(':')[3])})
    }
    const source = id()
    const grant = {pin,actions:single ? ['read'] : ['list','read'],resource:'logs',installation,area,entry:'logs',issued:Date.now()/1000-978307200}
    writeFileSync(join(grants,source+'.file-grant'),JSON.stringify(grant),{mode:0o600,flag:'wx'})
    const connector = await bind('connector','logs',{resources:['logs'],operations:['list','page','summary','extract'],fileTokens:{source}})
    const view = await bind('view','viewer',{connector:connector.id})
    if (single) await denied('oversized Widget window',bind('widget','errors',{connector:connector.id,configuration:{window:201}}))
    const widget = await bind('widget','errors',{connector:connector.id,...(single ? {configuration:{window:1}} : {})})
    if (single) assert.equal(widget.configuration.window,1)
    const skill = await bind('skill','explain',{connector:connector.id})
    const fields = row => ({area,binding:row.id,version:row.version,presentationVersion:4})
    const {page} = await api('page',fields(view))
    assert.equal(page.presentationVersion,4)
    assert.deepEqual(page.chat,[{mode:'temporary',connector:'logs',operation:'extract',layout:'text',fields:['line','message']}])
    await denied('missing chat capability',api('page',{...fields(view),hostCapabilities:{file:1}}))
    assert.equal(page.actions[0].operation,'page')
    assert.equal((await api('page',fields(widget))).page.dataSources[0].operation,'summary')
    const locales = (await catalog()).installations[0].locales
    assert.equal(locales['zh-Hans']['ui.log.pause'],'暂停')
    assert.equal(locales.en['ui.log.pause'],'Pause')
    async function read(operation,input={},override={}) {
      const result = await api('invoke',{...fields(operation==='summary' ? widget : view),
        requestID:id(),readOnly:operation==='list'||operation==='summary',operation,input,...override})
      assert.equal(result.status,'ok',operation + ' returned ' + result.status)
      return result.data
    }
    return {read,clear:async () => {
      for (const row of [skill,widget,view,connector]) await edit('remove',{binding:row.id})
    }}
  }
  writeFileSync(file,'INFO started\nERROR [build] Missing module\nFATAL retry failed\n')
  const single = await select(true)
  const summary = (await single.read('summary',{window:100})).items[0]
  assert.deepEqual(Object.keys(summary).sort(),['asOf','errors'])
  assert.equal(summary.errors,2)
  assert.ok(Number.isFinite(Date.parse(summary.asOf)))
  assert.equal((await single.read('summary',{window:1})).items[0].errors,1)
  await denied('out of range window',single.read('summary',{window:201}))
  appendFileSync(file,'ERROR [build] token=fixture')
  assert.equal((await single.read('summary')).items[0].errors,2)
  appendFileSync(file,'\n')
  assert.equal((await single.read('summary')).items[0].errors,3)
  assert.equal((await single.read('summary')).items[0].errors,3)
  appendFileSync(file,'x'.repeat(5000)+'\n')
  await denied('imprecise count',single.read('summary'))
  const original = (await single.read('list')).items[0].handle
  const singleResult = await single.read('page',{handle:original})
  assert.equal(singleResult.items.length,4)
  assert.ok(singleResult.partial && singleResult.items[3].message==='[redacted]')
  await single.clear()
  await denied('removed connector',single.read('list'))
  console.log('direct file, Widget, locale delivery and removal passed')
  const {read,clear} = await select(false)
  await denied('directory widget',read('summary'))
  await denied('old handle',read('page',{handle:original}))
  const extra = join(folder,'second.log')
  writeFileSync(extra,'INFO second\n')
  const listed = await read('list',{limit:1})
  assert.ok(listed.more && listed.offset===1)
  const rest = await read('list',{offset:listed.offset,limit:1})
  assert.ok(!rest.more && rest.offset===2)
  const files = [...listed.items,...rest.items]
  assert.deepEqual(files.map(item => item.name).sort(),['build.log','second.log'])
  const handle = files.find(item => item.name==='build.log').handle
  rmSync(extra)
  const page = (input={}) => read('page',{handle,...input})
  const second = await pair('Synthetic peer')
  token = second.token
  const peerHandle = (await read('list')).items[0].handle
  assert.ok(peerHandle && peerHandle !== handle)
  await denied('paired peer using the original handle',page())
  const peerRows = (await page({handle:peerHandle})).items
  assert.equal(peerRows[1].message,'Missing module')
  assert.ok(!JSON.stringify(peerRows).includes('token=fixture'))
  token = owner.token
  await denied('host using peer handle',page({handle:peerHandle}))
  const alt = id()
  await call('areas',{id:alt,name:'Other',icon:'book'})
  await edit('join',{workspaceID,installation,generation,area:alt})
  await denied('cross-Area page',read('page',{handle},{area:alt}))
  await edit('leave',{workspaceID,installation,generation,area:alt})
  await denied('unsupported host',read('list',{},{hostCapabilities:{}}))
  await denied('automatic content',read('page',{handle},{readOnly:true}))
  await denied('raw path',page({path:'build.log'}))
  await denied('mutate',read('delete',{handle}))
  await denied('missing cursor',page({mode:'next'}))
  await denied('bad timestamp',page({from:'2026-01-02'}))
  const instant = '2026-01-01T00:00:00Z'
  const json = JSON.stringify({timestamp:instant,source:'runner',level:'error',message:'Missing module',email:'synthetic@example.test'})
  const head = [instant+' ERROR [build] Missing module',json,'INFO other','WARN [build] Authorization: Bearer SYNTHETIC',
    'ERROR [build] postgres://db.invalid','ERROR user=TestPerson','ERROR [build] token=fixture'].join('\n')+'\n'
  writeFileSync(file,head)
  const rows = (await page()).items
  assert.equal(rows.length,7)
  assert.ok(rows[0].reference && rows[1].reference)
  assert.ok(rows.slice(3).every(r => r.message==='[redacted]' && !r.reference))
  assert.ok(!JSON.stringify(rows).match(/SYNTHETIC|example.test|TestPerson|db.invalid|fixture/))
  await denied('View cannot extract',read('extract',{reference:rows[0].reference}))
  const query = {source:'RUN',keyword:'modULE',level:'error',from:instant,to:'2026-01-01T08:00:00+08:00'}
  assert.deepEqual((await page(query)).items.map(r => r.line),[2])
  assert.equal((await page({keyword:'SYNTHETIC'})).items.length,0)
  const first = await page({limit:1})
  const next = {mode:'next',cursor:first.cursor,limit:1}
  assert.equal((await page(next)).items[0].line,2)
  await denied('changed filter',page({...next,level:'debug'}))
  console.log('closed projections, literal filters, approval boundary and cursor passed')

  const literal = '构建失败 · echo sample · [check](example.invalid/test)'
  writeFileSync(file,'ERROR [build] '+literal+'\nWARN [build] https://example.invalid/test\nINFO [build] \n')
  const evidence = (await page()).items
  assert.equal(evidence[0].message,literal)
  assert.ok(evidence[0].reference)
  assert.equal(evidence[1].message,'[redacted]')
  assert.ok(evidence.slice(1).every(row => !row.reference))
  console.log('plain command and link text, URL suppression and empty message passed')

  // An empty match page can still carry a continuation.
  writeFileSync(file,'INFO ready\n'.repeat(512)+'ERROR [build] 缺少模块\n')
  const sparse = await page({keyword:'模块'})
  assert.ok(sparse.more && sparse.items.length===0)
  const match = await page({keyword:'模块',cursor:sparse.cursor,mode:'next'})
  assert.deepEqual(match.items.map(row => row.line),[513])
  const lines = 'INFO [builder] compile pass\n'.repeat(50000)
  const start = 'ERROR [build] Bearer SYN'
  const boundary = Buffer.byteLength(lines)+Buffer.byteLength(start)
  const filler = 262144 - boundary % 262144
  const padding = 'INFO pad\n'.repeat(Math.floor(filler/9)-1)
  const prefix = lines + padding + 'a'.repeat(filler-padding.length-1) + '\n' + start
  assert.equal(Buffer.byteLength(prefix) % 262144,0)
  writeFileSync(file,prefix)
  let tail = await page({mode:'tail',limit:10})
  assert.ok(tail.partial)
  assert.equal(tail.items.length,10)
  assert.ok(tail.items.every(row => row.line===0 && row.reference===''))
  assert.ok(!JSON.stringify(tail).includes('SYN'))
  const follow = async () => {
    tail = await page({mode:'next',cursor:tail.cursor,limit:10})
    return tail.items
  }
  appendFileSync(file,'THETIC')
  assert.equal((await follow()).length,0)
  assert.ok(tail.partial)
  appendFileSync(file,'\n')
  const sealed = await follow()
  assert.equal(sealed.length,1)
  assert.equal(sealed[0].message,'[redacted]')
  assert.equal(sealed[0].reference,'')
  const seen = []
  for (let n=0; n<16; n++) {
    appendFileSync(file,'INFO [build] pass ' + n + '\n')
    const chunk = await follow()
    assert.equal(chunk.length,1)
    seen.push(chunk[0].message)
  }
  assert.deepEqual(seen,Array.from({length:16},(_,n) => 'pass '+n))
  assert.equal((await follow()).length,0)
  appendFileSync(file,Buffer.from([255,10]))
  appendFileSync(file,'x'.repeat(5000)+'\nINFO done\n')
  assert.deepEqual((await follow()).map(row => row.message),['done'])
  assert.ok(tail.partial)
  console.log('follow passed',Buffer.byteLength(prefix),'bytes, split secret, 16 appends, malformed records')
  writeFileSync(file,'INFO reset\n')
  assert.equal((await follow()).length,0)
  assert.equal(tail.status,'truncated')
  assert.equal(tail.cursor,'')
  const reset = await page()
  assert.equal(reset.items[0].message,'reset')
  const old = join(root,'old.log')
  renameSync(file,old)
  writeFileSync(file,'INFO replacement\n')
  const rotated = await page({mode:'next',cursor:reset.cursor})
  assert.equal(rotated.status,'rotated')
  assert.equal(rotated.cursor,'')
  assert.equal(rotated.items.length,0)
  const replacement = (await read('list')).items[0].handle
  const outOfScope = join(root,'unselected.log')
  renameSync(file,outOfScope)
  symlinkSync(outOfScope,file)
  await denied('replacement symlink',page({handle:replacement}))
  rmSync(file)
  renameSync(outOfScope,file)
  const last = (await read('list')).items[0].handle
  const before = await page({handle:last})
  assert.equal(before.items[0].message,'replacement')
  // A stopped reader must not retain the selected file.
  const descriptors = run('/usr/sbin/lsof','-nP','-p',String(child.pid),'-Fn')
  assert.ok(!descriptors.includes(file))
  await edit('areaEnabled',{workspaceID,area,enabled:false})
  await denied('disabled Area',read('list'))
  await edit('areaEnabled',{workspaceID,area,enabled:true})
  await denied('stale cursor after re-enable',page({handle:last,mode:'next',cursor:before.cursor}))
  await clear()
  await denied('revoked reader',read('list'))
  await edit('leave',{area,workspaceID,installation,generation})
  await edit('uninstall',{installation})
  const end = await catalog()
  assert.ok(!end.bindings.length && !end.installations.length)
  assert.equal(readFileSync(file,'utf8'),'INFO replacement\n')
  assert.equal(readFileSync(old,'utf8'),'INFO reset\n')
  console.log('truncation, rotation, links, descriptor release, revocation, uninstall and retention passed')
} finally {
  if (child.exitCode===null) {
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'),5000)
    await exited
    clearTimeout(timer)
  }
  rmSync(root,{recursive:true,force:true})
}
