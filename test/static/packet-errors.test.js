'use strict'

const assert = require('assert')
const { EventEmitter } = require('events')
const bedrock = require('bedrock-protocol')
const BotState = require('../../src/state')
const pluginLoader = require('../../src/plugin-loader')
const { ignoreMalformedServerScriptDebugDrawerPackets } = require('../../src/utils/packet-errors')

function makeClient (parsePacketBuffer) {
  const client = new EventEmitter()
  client.deserializer = { parsePacketBuffer }
  return client
}

describe('malformed script debug drawer packets', function () {
  it('installs the filter after a delayed client initializes', function () {
    const originalCreateClient = bedrock.createClient
    const originalInjectAll = pluginLoader.injectAll
    const client = new EventEmitter()
    const parseError = Object.assign(new Error('incomplete packet'), { partialReadError: true })
    const errors = []
    const warnings = []
    bedrock.createClient = () => client
    pluginLoader.injectAll = () => {}

    try {
      const bot = new BotState({ version: '1.26.40', loggingEnabled: false })
      bot.logger = { warn: (...args) => warnings.push(args) }
      bot.start()
      client.deserializer = { parsePacketBuffer: () => { throw parseError } }
      client.on('error', error => errors.push(error))
      client.emit('connect_allowed')

      assert.throws(() => client.deserializer.parsePacketBuffer(Buffer.from([0xc8, 0x02])), parseError)
      client.emit('error', parseError)

      assert.deepStrictEqual(errors, [])
      assert.strictEqual(warnings.length, 1)
    } finally {
      bedrock.createClient = originalCreateClient
      pluginLoader.injectAll = originalInjectAll
    }
  })

  it('does not install the filter when the runtime option is disabled', function () {
    const originalCreateClient = bedrock.createClient
    const originalInjectAll = pluginLoader.injectAll
    const client = new EventEmitter()
    const parseError = Object.assign(new Error('incomplete packet'), { partialReadError: true })
    const errors = []
    bedrock.createClient = () => client
    pluginLoader.injectAll = () => {}

    try {
      const bot = new BotState({
        version: '1.26.40',
        loggingEnabled: false,
        ignoreMalformedScriptDebugDrawerPackets: false
      })
      bot.start()
      client.deserializer = { parsePacketBuffer: () => { throw parseError } }
      client.on('error', error => errors.push(error))
      client.emit('connect_allowed')

      assert.throws(() => client.deserializer.parsePacketBuffer(Buffer.from([0xc8, 0x02])), parseError)
      client.emit('error', parseError)

      assert.deepStrictEqual(errors, [parseError])
    } finally {
      bedrock.createClient = originalCreateClient
      pluginLoader.injectAll = originalInjectAll
    }
  })

  it('drops incomplete debug drawer packets without emitting a client error', function () {
    const parseError = Object.assign(new Error('incomplete packet'), { partialReadError: true })
    const client = makeClient(() => { throw parseError })
    const errors = []
    const warnings = []
    client.on('error', error => errors.push(error))

    ignoreMalformedServerScriptDebugDrawerPackets(client, '1.26.40', {
      warn: (...args) => warnings.push(args)
    })

    assert.throws(() => client.deserializer.parsePacketBuffer(Buffer.from([0xc8, 0x02])), parseError)
    client.emit('error', parseError)

    assert.deepStrictEqual(errors, [])
    assert.strictEqual(warnings.length, 1)
  })

  it('continues to emit parse errors for other packet IDs', function () {
    const parseError = Object.assign(new Error('incomplete packet'), { partialReadError: true })
    const client = makeClient(() => { throw parseError })
    const errors = []
    client.on('error', error => errors.push(error))

    ignoreMalformedServerScriptDebugDrawerPackets(client, '1.26.40', { warn: () => {} })

    assert.throws(() => client.deserializer.parsePacketBuffer(Buffer.from([0x01])), parseError)
    client.emit('error', parseError)

    assert.deepStrictEqual(errors, [parseError])
  })

  it('continues to emit non-partial errors from the debug drawer packet', function () {
    const parseError = new Error('invalid packet data')
    const client = makeClient(() => { throw parseError })
    const errors = []
    client.on('error', error => errors.push(error))

    ignoreMalformedServerScriptDebugDrawerPackets(client, '1.26.40', { warn: () => {} })

    assert.throws(() => client.deserializer.parsePacketBuffer(Buffer.from([0xc8, 0x02])), parseError)
    client.emit('error', parseError)

    assert.deepStrictEqual(errors, [parseError])
  })
})
