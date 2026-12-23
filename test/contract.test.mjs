import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import logs from '../component/connector/logs.json' with {type: 'json'}
import manifest from '../component/component.json' with {type: 'json'}
import cases from './fixtures/contracts.json' with {type: 'json'}

test('One local read-only source and one caller per profile', () => {
  assert.equal(manifest.minAidesVersion, '0.8.0')
  assert.deepEqual(logs.resources, [{id:'logs', type:'directory'}])
  assert.deepEqual(Object.keys(logs).sort(), ['operations','resources'])
  for (const op of logs.operations) {
    const caller = {list:'view', page:'view', summary:'widget', extract:'agent'}[op.id]
    assert.ok(caller)
    assert.deepEqual(op.availability, [caller])
    assert.deepEqual(op.resources, ['logs'])
    assert.deepEqual(op.effects, ['read'])
    const action = ['list','summary'].includes(op.id) ? 'list' : 'read'
    assert.deepEqual(op.execution, {adapter:'host', version:1, capability:'file', action, profile:{id:'logs.' + op.id}})
    assert.equal(op.input.additionalProperties, false)
    assert.equal(op.output.additionalProperties, false)
    assert.equal(op.connection, undefined)
  }
})

test('Page requests and results stay bounded and closed', () => {
  const {input,output} = logs.operations.find(o => o.id === 'page')
  assert.deepEqual(input.required, ['handle'])
  assert.deepEqual(input.properties.mode.enum, ['first','next','tail'])
  assert.equal(input.properties.limit.maximum, 100)
  assert.equal(output.properties.items.maxItems, 100)
  assert.deepEqual(output.properties.items.items.required.sort(), ['level','line','message','reference','source','time'])
  assert.equal(output.properties.items.items.additionalProperties, false)
  assert.deepEqual(output.properties.status.enum, ['ok','truncated','rotated'])
})

test('CLI accepts each positive example and rejects invalid contracts', {skip:!process.env.AIDES_COMPONENT_CLI}, () => {
  const result = JSON.parse(execFileSync(process.execPath,
    [process.env.AIDES_COMPONENT_CLI,'test','component','test/fixtures/contracts.json','--json'],
    {cwd:new URL('../', import.meta.url)}))
  assert.equal(result.cases, cases.length)
})
