// Minimal fake ctx for apply() smoke tests, derived from
// D:\deepseek\_pm\collab-pair\07-harness-probe.md.
//
// The important detail: index.js registers tools as
//   ctx.tools.register(definition, { when })
// so the `when` gate is the SECOND argument, not part of the definition.

export function createFakeCtx(options = {}) {
  const storage = options.storage ?? 'none' // 'none' | 'domain' | 'failing'
  const tools = []
  const commands = []
  const sections = []
  const listeners = []
  const effects = []
  const logs = []
  const tables = new Map()
  let domainCount = 0
  let closedCount = 0

  function createTable(map) {
    return {
      entries: () => [...map.entries()],
      get: (key) => map.get(key),
      set: (key, value) => { map.set(key, value); return value },
      put: (key, value) => { map.set(key, value); return value },
      delete: (key) => map.delete(key),
    }
  }

  function createDomain(schema) {
    domainCount += 1
    const local = new Map()
    for (const [name, map] of tables) local.set(name, map)
    for (const name of Object.keys(schema?.tables ?? {})) {
      if (!local.has(name)) local.set(name, new Map())
      tables.set(name, local.get(name))
    }
    return {
      table(name) {
        if (!local.has(name)) {
          local.set(name, new Map())
          tables.set(name, local.get(name))
        }
        return createTable(local.get(name))
      },
      close: async () => { closedCount += 1 },
    }
  }

  const facility = storage === 'none' ? undefined : {
    open: async (schema) => {
      if (storage === 'failing') throw new Error('storage offline (fixture)')
      return createDomain(schema)
    },
  }

  const ctx = {
    logger: {
      info: (message) => { logs.push(`info: ${String(message)}`) },
      warn: (message) => { logs.push(`warn: ${String(message)}`) },
      error: (message) => { logs.push(`error: ${String(message)}`) },
      debug: (message) => { logs.push(`debug: ${String(message)}`) },
    },
    effect: (fn) => { effects.push(fn); return () => {} },
    on: (event, handler) => { listeners.push({ event, handler }); return () => {} },
    systemPrompt: {
      section: (definition) => { sections.push(definition); return () => {} },
    },
    tools: {
      register: (definition, toolOptions = {}) => { tools.push({ definition, options: toolOptions }); return () => {} },
    },
    commands: {
      register: (definition) => { commands.push(definition); return () => {} },
    },
    sessions: {
      get: () => undefined,
      list: () => [],
    },
    agents: {
      get: () => undefined,
      list: () => [],
    },
    get: (name) => (name === 'storageDomain' ? facility : undefined),
  }

  async function dispose() {
    for (const effect of effects) {
      try {
        const cleanup = effect()
        if (typeof cleanup === 'function') await cleanup()
      } catch (error) {
        logs.push(`dispose error: ${String(error)}`)
      }
    }
  }

  return {
    ctx,
    tools,
    commands,
    sections,
    listeners,
    effects,
    logs,
    tables,
    storage,
    domainCount: () => domainCount,
    closedCount: () => closedCount,
    dispose,
  }
}
