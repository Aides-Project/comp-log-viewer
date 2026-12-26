import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, cpSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import manifest from '../component/component.json' with {type: 'json'}
import logs from '../component/connector/logs.json' with {type: 'json'}
import view from '../component/views/viewer.json' with {type: 'json'}
import widget from '../component/widgets/errors.json' with {type: 'json'}
import en from '../component/locales/en.json' with {type: 'json'}
import zh from '../component/locales/zh-Hans.json' with {type: 'json'}

test('The only automatic View request lists names. Reading rows requires a choice.', () => {
  assert.deepEqual(view.dataSources.map(item => item.operation), ['list'])
  assert.equal(view.state.handle, '')
  assert.deepEqual(view.layout.find(control => control.id === 'handle').fields, ['handle','name'])
  assert.deepEqual(view.actions.map(a => a.operation), ['page'])
  const {input} = view.actions[0]
  for (const key of ['handle','mode','level','source','keyword','from','to','limit']) {
    assert.equal(input[key], '$state.' + key)
    assert.ok(Object.hasOwn(view.state, key))
  }
  const result = view.layout.find(control => control.type === 'result')
  assert.deepEqual(result.fields, ['line','time','level','source','message'])
  assert.equal(view.state.mode, 'first')
  assert.deepEqual(logs.operations.map(o => o.id), ['list','page','summary','extract'])
})

test('Only counts and freshness can reach the Widget', () => {
  assert.equal(widget.target, manifest.views[0].id)
  assert.deepEqual(widget.dataSources.map(item => item.operation), ['summary'])
  assert.deepEqual(widget.dataSources[0].input, {})
  const {window} = widget.configuration.properties
  assert.equal(window.type, 'integer')
  assert.deepEqual([window.minimum, window.default, window.maximum], [1,100,200])
  assert.equal(widget.configuration.additionalProperties, false)
  assert.ok(en['ui.log.window'] && zh['ui.log.window'])
  assert.deepEqual(widget.layout.flatMap(control => control.fields), ['errors','asOf'])
  const row = logs.operations.find(o => o.id === 'summary').output.properties.items
  assert.equal(row.maxItems, 1)
  assert.deepEqual(Object.keys(row.items.properties), ['errors','asOf'])
  assert.equal(row.items.additionalProperties, false)
  assert.equal(widget.actions, undefined)
})

test('One approved opaque reference is the only Agent workflow', () => {
  const [op] = logs.operations.filter(o => o.availability.includes('agent'))
  assert.equal(op.id, 'extract')
  assert.deepEqual(Object.keys(op.input.properties), ['reference'])
  assert.deepEqual(op.input.required, ['reference'])
  assert.deepEqual(Object.keys(op.output.properties), ['line','message'])
  assert.equal(op.output.properties.line.minimum, 1)
  const text = readFileSync(new URL('../component/' + manifest.skills[0].entry, import.meta.url), 'utf8')
  for (const phrase of ['local model', 'this turn', 'separate approval', 'untrusted evidence', 'Do not run commands']) {
    assert.ok(text.includes(phrase))
  }
})

test('Both languages cover all metadata, controls and host-rendered log actions', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  assert.equal(en['component.description'], manifest.description)
  for (const page of [view,widget]) {
    assert.equal(page.presentationVersion, 4)
    for (const [,key] of JSON.stringify(page).matchAll(/@l10n:([\w.-]+)/g)) assert.ok(en[key] && zh[key])
  }
  for (const key of ['choose','pause','resume','top','bottom','partial','truncated','rotated','copy','hint']) {
    assert.ok(en['ui.log.' + key] && zh['ui.log.' + key])
  }
})

test('Adding a partial locale needs only a JSON file', {skip:!process.env.AIDES_COMPONENT_CLI}, t => {
  const dir = mkdtempSync(join(tmpdir(), 'log-viewer-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const root = join(dir, 'component')
  cpSync(new URL('../component/', import.meta.url), root, {recursive:true})
  writeFileSync(join(root,'locales/fr.json'), JSON.stringify({'view.viewer.name':'Journaux'}))
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [process.env.AIDES_COMPONENT_CLI,...args,'--json']))
  const {coverage} = run('locales', root).locales
  assert.equal(coverage.fr.translated, 1)
  assert.ok(coverage.fr.missing.includes('widget.errors.name'))
  const pkg = run('package', root, dir)
  const archive = join(dir, pkg.filename)
  assert.equal(run('verify', archive, archive + '.sha256').sha256, pkg.sha256)
})

test('Chat has one temporary literal result and no active content or additional read', () => {
  assert.deepEqual(view.chat, [{
    mode:'temporary', connector:'logs', operation:'extract', layout:'text', fields:['line','message']
  }])
  assert.equal(widget.chat, undefined)
  const [card] = view.chat
  const op = logs.operations.find(o => o.id === card.operation)
  assert.deepEqual(op.availability, ['agent'])
  assert.deepEqual(op.output.required, card.fields)
  assert.equal(op.output.properties.message.maxLength, 2048)
  assert.equal(op.output.additionalProperties, false)
  const result = view.layout.find(control => control.type === 'result')
  for (const language of [en, zh]) {
    for (const field of card.fields) assert.ok(language["field." + field]?.trim())
    for (const key of [view.title, view.emptyState, view.errorState, ...card.fields.map(f => result.columns[f].label)]) {
      assert.ok(language[key.slice('@l10n:'.length)]?.trim())
    }
  }
  assert.match(en['ui.log.hint'], /temporary card/)
  assert.match(zh['ui.log.hint'], /临时卡片/)
})

test('CLI rejects a View read, a secret field, or a new action in a temporary card', {skip:!process.env.AIDES_COMPONENT_CLI}, t => {
  const dir = mkdtempSync(join(tmpdir(), 'log-viewer-chat-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const root = join(dir, 'component')
  cpSync(new URL('../component/', import.meta.url), root, {recursive:true})
  const validate = () => execFileSync(process.execPath, [process.env.AIDES_COMPONENT_CLI,'validate',root,'--json'], {stdio:'pipe'})
  validate()
  for (const change of [
    {operation:'page',fields:['items.message']}, {fields:['line','reference']},
    {action:'page'}, {url:'https://example.invalid'}
  ]) {
    writeFileSync(join(root,'views/viewer.json'), JSON.stringify({...view,chat:[{...view.chat[0],...change}]}))
    assert.throws(validate, error => error.status > 0 && /chat/.test(error.stdout + error.stderr))
  }
})
