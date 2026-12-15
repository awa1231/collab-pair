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
  const skills = []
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
    // Cordis runs an effect callback as soon as it is registered and keeps the
    // returned cleanup for disposal. Keeping that timing matters: the plugin
    // registers its bundled skill inside an effect, so deferring the callback
    // would make the skill invisible until dispose().
    effect: (fn, label) => {
      let cleanup
      try {
        cleanup = fn()
      } catch (error) {
        logs.push(`effect error: ${String(error)}`)
      }
      effects.push({ label: typeof label === 'string' ? label : '', cleanup })
      return () => {
        if (typeof cleanup === 'function') return cleanup()
        return undefined
      }
    },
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
    skills: {
      register: (definition) => {
        skills.push(definition)
        return () => {
          const index = skills.indexOf(definition)
          if (index >= 0) skills.splice(index, 1)
        }
      },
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
    for (const effect of [...effects].reverse()) {
      try {
        if (typeof effect.cleanup === 'function') await effect.cleanup()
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
    skills,
    logs,
    tables,
    storage,
    domainCount: () => domainCount,
    closedCount: () => closedCount,
    dispose,
  }
}
