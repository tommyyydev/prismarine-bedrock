function packetIdForName (version, packetName) {
  const protocol = require('minecraft-data')(`bedrock_${version}`).protocol
  const nameField = protocol.types.mcpe_packet[1].find(field => field.name === 'name')
  const mappings = nameField.type[1].mappings
  const entry = Object.entries(mappings).find(([, name]) => name === packetName)
  return entry ? Number(entry[0]) : null
}

function readPacketId (packet) {
  if (!Buffer.isBuffer(packet)) return null

  let packetId = 0
  for (let offset = 0, shift = 0; offset < packet.length && shift < 35; offset++, shift += 7) {
    const byte = packet[offset]
    packetId += (byte & 0x7f) * (2 ** shift)
    if ((byte & 0x80) === 0) return packetId
  }

  return null
}

function ignoreMalformedServerScriptDebugDrawerPackets (client, version, logger) {
  const debugDrawerPacketId = packetIdForName(version, 'server_script_debug_drawer')
  if (debugDrawerPacketId == null) return

  const ignoredErrors = new WeakSet()
  const parsePacketBuffer = client.deserializer.parsePacketBuffer
  client.deserializer.parsePacketBuffer = function (packet) {
    try {
      return parsePacketBuffer.call(this, packet)
    } catch (error) {
      if (error?.partialReadError === true && readPacketId(packet) === debugDrawerPacketId) {
        ignoredErrors.add(error)
      }
      throw error
    }
  }

  const emit = client.emit
  client.emit = function (event, ...args) {
    if (event === 'error' && ignoredErrors.has(args[0])) {
      logger.warn('Ignoring incomplete server_script_debug_drawer packet')
      return false
    }
    return emit.call(this, event, ...args)
  }
}

module.exports = { ignoreMalformedServerScriptDebugDrawerPackets }
