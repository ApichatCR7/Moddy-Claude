import type { EngineInterface, Register } from 'claude-code'

import { openPane, restoreAdvisor } from './actions'
import { drawPane } from './pane'
import { noteAdvisorRun, refresh, setNotice } from './state'

/** The slash command that opens the Pane. */
const COMMAND = 'session-controls'

/**
 * Declares `/session-controls`; declaring it again replaces it. It runs at
 * once mid-turn too: opening the Pane leaves the turn alone.
 */
async function registerCommand($: EngineInterface): Promise<void> {
  await $.command.register({
    name: COMMAND,
    description: 'Open the Session controls Pane.',
    immediate: true,
  })
}

/** Opens the Pane for `/session-controls` and prints nothing. */
async function runCommand($: EngineInterface): Promise<{ text: string }> {
  await openPane($)

  return { text: '' }
}

export const register: Register = on => {
  // So the Pane is ready before the first message.
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await registerCommand($)
    await restoreAdvisor($)
    await refresh($)

    return started
  })

  // After each main turn: this also catches what the person typed meanwhile
  // (`/autocompact`, `/advisor`, `/model`).
  on('session.measure', async ($, e, next) => {
    const measured = await next(e)
    // A Mod installed mid-session missed `session.start`.
    await registerCommand($)
    // Claude Code's words about an earlier change may be stale by now.
    await setNotice($, null)
    await refresh($)

    return measured
  })

  // A slash command runs no turn, so `session.measure` would not catch it:
  // the Pane shows what `/advisor` or `/autocompact` did as soon as it ran.
  on('command.run', { command: 'advisor' }, async ($, e, next) => {
    const result = await next(e)
    await noteAdvisorRun($, e.args, result.text ?? '')
    await refresh($)

    return result
  })

  on('command.run', { command: 'autocompact' }, async ($, e, next) => {
    const result = await next(e)
    await refresh($)

    return result
  })

  on('command.run', { command: COMMAND }, $ => runCommand($))

  // The same id `openPane` opens the Pane under.
  on('ui.render', { component: 'Pane', requestId: 'session-controls' }, ($, e) =>
    drawPane($, e),
  )
}
