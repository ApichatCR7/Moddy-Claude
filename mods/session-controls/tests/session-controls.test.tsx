import { expect, test } from 'claude-code/testing'

import { fakeEngine, measured, startSession, typed } from './engine'
import type { Call } from './engine'
import {
  ABOVE_PROMPT,
  PANE,
  PANE_ID,
  chosenIn,
  lockedText as locked,
  optionsOf,
} from './screen'

const paneOpens = (calls: Call[]) => calls.filter(one => one.call === 'ui.open')

// The row above the prompt belongs to the desktop app: the Mod draws nothing
// there, so whatever Claude Code draws itself is what shows.
test('the Mod draws nothing above the prompt', async ($, on) => {
  fakeEngine(on, { contextUsage: 62, advisorModel: 'opus' })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  await startSession($)

  const ui = await $.ui.mount(ABOVE_PROMPT)

  expect(await ui.find({ type: 'Text', text: 'engine' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'autocompact' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'advisor' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'pane' })).toBeUndefined()
  await ui.unmount()
})

test('starting a session registers /session-controls', async ($, on) => {
  const engine = fakeEngine(on)

  await startSession($)

  expect(engine.calls).toContainEqual({ call: 'command.register', name: 'session-controls' })
})

test('/session-controls opens the Pane', async ($, on) => {
  const engine = fakeEngine(on)
  await startSession($)

  await $.command.run(typed('session-controls', ''))

  expect(paneOpens(engine.calls)).toEqual([
    { call: 'ui.open', pane: { id: PANE_ID, title: 'Session controls' } },
  ])
})

// Installing the Mod from the desktop app makes it active in the session that
// is already open, so `session.start` has passed before the Mod is there.
test('/session-controls is registered after the first turn on a session the Mod joined after it started', async ($, on) => {
  const engine = fakeEngine(on)

  await $.session.measure(measured(10))

  expect(engine.calls).toContainEqual({ call: 'command.register', name: 'session-controls' })
})

test('tapping Autocompact in the Pane sets the autoCompact config row to off, and the Pane shows it off', async ($, on) => {
  const engine = fakeEngine(on)
  await startSession($)
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'autocompact' })

  expect(engine.calls).toContainEqual({
    call: 'config.set',
    key: 'autoCompact',
    value: false,
  })
  expect((await ui.find({ type: 'Button', key: 'autocompact' }))?.text).toContain('OFF')
  await ui.unmount()
})

test('tapping Autocompact while it is off turns it on', async ($, on) => {
  const engine = fakeEngine(on, { isAutoCompactEnabled: false })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'autocompact' })

  expect(engine.calls).toContainEqual({
    call: 'config.set',
    key: 'autoCompact',
    value: true,
  })
  expect((await ui.find({ type: 'Button', key: 'autocompact' }))?.text).toContain('ON')
  await ui.unmount()
})

for (const variable of ['DISABLE_AUTO_COMPACT', 'DISABLE_COMPACT']) {
  test(`${variable} makes the Autocompact control Locked with a reason, and no toggle`, async ($, on) => {
    const engine = fakeEngine(on, { env: { [variable]: '1' } })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await locked(ui, 'Autocompact')).toContain(variable)
    expect(await ui.find({ type: 'Button', key: 'autocompact' })).toBeUndefined()
    expect(engine.calls.filter(call => call.call === 'config.set')).toEqual([])
    await ui.unmount()
  })
}

test('an environment variable set to 0 does not lock Autocompact', async ($, on) => {
  fakeEngine(on, { env: { DISABLE_AUTO_COMPACT: '0' } })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Button', key: 'autocompact' })).toBeDefined()
  await ui.unmount()
})

test('a managed source that owns the autoCompact row makes Autocompact Locked', async ($, on) => {
  fakeEngine(on, { isAutoCompactRowLocked: true })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await locked(ui, 'Autocompact')).toContain('organization')
  expect(await ui.find({ type: 'Button', key: 'autocompact' })).toBeUndefined()
  await ui.unmount()
})

test('a saved Advisor model changed elsewhere shows in the Pane after the next turn', async ($, on) => {
  const engine = fakeEngine(on, { advisorModel: 'opus' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  engine.state.advisorModel = 'sonnet'
  await $.session.measure(measured(10))

  expect(await chosenIn(ui, 'advisor')).toBe('Sonnet')
  await ui.unmount()
})

test('on a 1M-window model the Pane offers 400k, 500k and 1M, each showing where it compacts', async ($, on) => {
  fakeEngine(on, { window: 1_000_000, autoCompactWindow: 500_000, autocompactSource: 'settings' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await optionsOf(ui, 'threshold')).toEqual(['400k (compacts at ~367k)', '500k (compacts at ~467k)', '1M (compacts at ~967k)'])
  expect(await chosenIn(ui, 'threshold')).toBe('500k (compacts at ~467k)')
  await ui.unmount()
})

test('options larger than the model window are left out', async ($, on) => {
  fakeEngine(on, { window: 500_000, autoCompactWindow: 400_000, autocompactSource: 'settings' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await optionsOf(ui, 'threshold')).toEqual(['400k (compacts at ~367k)', '500k (compacts at ~467k)'])
  await ui.unmount()
})

test('on a 200k-window model none of 400k, 500k or 1M is offered', async ($, on) => {
  fakeEngine(on, { window: 200_000 })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await optionsOf(ui, 'threshold')).toEqual(['Auto'])
  await ui.unmount()
})

test('picking 500k runs the autocompact command with 500000', async ($, on) => {
  const engine = fakeEngine(on, { window: 1_000_000 })
  await startSession($)
  const pane = await $.ui.mount(PANE)

  await pane.select({ key: 'threshold', value: '500000' })

  expect(engine.calls).toContainEqual({
    call: 'command.run',
    command: 'autocompact',
    args: '500000',
  })
  expect(await chosenIn(pane, 'threshold')).toBe('500k (compacts at ~467k)')
  await pane.unmount()
})

test("while Claude Code's default applies, the Pane shows Auto as the current value but offers only 400k, 500k and 1M", async ($, on) => {
  fakeEngine(on, { window: 1_000_000 })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await optionsOf(ui, 'threshold')).toEqual(['400k (compacts at ~367k)', '500k (compacts at ~467k)', '1M (compacts at ~967k)', 'Auto'])
  expect(await chosenIn(ui, 'threshold')).toBe('Auto')
  await ui.unmount()
})

test('a threshold set earlier that is not one of the options is still shown as the current value', async ($, on) => {
  fakeEngine(on, { window: 1_000_000, autoCompactWindow: 123_000, autocompactSource: 'settings' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await chosenIn(ui, 'threshold')).toBe('123k (compacts at ~90k)')
  await ui.unmount()
})

test('an environment variable that forces the Autocompact window makes the Compact threshold Locked', async ($, on) => {
  const engine = fakeEngine(on, {
    env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '150000' },
    autoCompactWindow: 150_000,
    autocompactSource: 'env',
  })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await locked(ui, 'Compact threshold')).toContain('CLAUDE_CODE_AUTO_COMPACT_WINDOW')
  expect(await locked(ui, 'Compact threshold')).toContain('150k (compacts at ~117k)')
  expect(await ui.find({ type: 'Select', key: 'threshold' })).toBeUndefined()
  expect(engine.calls.filter(call => call.call === 'command.run')).toEqual([])
  await ui.unmount()
})

test('the Pane offers Fable, Opus, Sonnet and Off as the Advisor model, with the current one chosen', async ($, on) => {
  fakeEngine(on, { advisorModel: 'opus' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await optionsOf(ui, 'advisor')).toEqual(['Fable', 'Opus', 'Sonnet', 'Off'])
  expect(await chosenIn(ui, 'advisor')).toBe('Opus')
  await ui.unmount()
})

test('picking an Advisor model runs the advisor command with it, and the Pane shows the result', async ($, on) => {
  const engine = fakeEngine(on, { advisorModel: 'opus' })
  await startSession($)
  const pane = await $.ui.mount(PANE)

  await pane.select({ key: 'advisor', value: 'sonnet' })

  expect(engine.calls).toContainEqual({
    call: 'command.run',
    command: 'advisor',
    args: 'sonnet',
  })
  expect(await chosenIn(pane, 'advisor')).toBe('Sonnet')
  await pane.unmount()
})

test('picking Off runs the advisor command with off', async ($, on) => {
  const engine = fakeEngine(on, { advisorModel: 'opus' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  await ui.select({ key: 'advisor', value: 'off' })

  expect(engine.calls).toContainEqual({
    call: 'command.run',
    command: 'advisor',
    args: 'off',
  })
  expect(await chosenIn(ui, 'advisor')).toBe('Off')
  await ui.unmount()
})

test('when Claude Code rejects an Advisor model its text is shown and the display keeps the real value', async ($, on) => {
  const rejection = 'Opus cannot advise a main model that ranks above it.'
  fakeEngine(on, { advisorModel: 'sonnet', advisorRejection: rejection })
  await startSession($)
  const pane = await $.ui.mount(PANE)

  await pane.select({ key: 'advisor', value: 'opus' })

  expect(await pane.find({ type: 'Text', text: rejection })).toBeDefined()
  expect(await chosenIn(pane, 'advisor')).toBe('Sonnet')
  await pane.unmount()
})

test('an Advisor model saved as something else is still shown as the current value', async ($, on) => {
  fakeEngine(on, { advisorModel: 'claude-haiku-9' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await chosenIn(ui, 'advisor')).toBe('claude-haiku-9')
  await ui.unmount()
})

test('CLAUDE_CODE_DISABLE_ADVISOR_TOOL makes the Advisor Locked with a reason in the Pane', async ($, on) => {
  const engine = fakeEngine(on, {
    advisorModel: 'opus',
    env: { CLAUDE_CODE_DISABLE_ADVISOR_TOOL: '1' },
  })
  await startSession($)
  const pane = await $.ui.mount(PANE)

  expect(await locked(pane, 'Advisor')).toContain('CLAUDE_CODE_DISABLE_ADVISOR_TOOL')
  expect(await pane.find({ type: 'Select', key: 'advisor' })).toBeUndefined()
  expect(engine.calls.filter(call => call.call === 'command.run')).toEqual([])
  await pane.unmount()
})

test('an Advisor that Claude Code does not offer (account or provider) is Locked with a reason', async ($, on) => {
  fakeEngine(on, { isAdvisorOffered: false })
  await startSession($)
  const pane = await $.ui.mount(PANE)

  expect(await locked(pane, 'Advisor')).toContain('account or provider')
  expect(await pane.find({ type: 'Select', key: 'advisor' })).toBeUndefined()
  await pane.unmount()
})

test('with Autocompact off, the Compact threshold names no compaction point', async ($, on) => {
  fakeEngine(on, {
    window: 1_000_000,
    autoCompactWindow: 400_000,
    autocompactSource: 'settings',
    isAutoCompactEnabled: false,
  })
  await startSession($)
  const pane = await $.ui.mount(PANE)

  expect(await optionsOf(pane, 'threshold')).toEqual(['400k', '500k', '1M'])
  expect(await chosenIn(pane, 'threshold')).toBe('400k')
  await pane.unmount()
})

test("the Pane follows Claude Code's buffer when it is not the usual 33k", async ($, on) => {
  fakeEngine(on, {
    window: 1_000_000,
    autoCompactWindow: 400_000,
    autocompactSource: 'settings',
    compactBuffer: 20_000,
  })
  await startSession($)
  const pane = await $.ui.mount(PANE)

  expect(await chosenIn(pane, 'threshold')).toBe('400k (compacts at ~380k)')
  await pane.unmount()
})

test('when Claude Code refuses the Autocompact change the reason is shown and the Pane keeps the real state', async ($, on) => {
  const reason = 'Autocompact is managed by your organization.'
  const engine = fakeEngine(on, { configDeny: reason })
  await startSession($)
  const pane = await $.ui.mount(PANE)

  await pane.press({ key: 'autocompact' })

  expect(engine.calls).toContainEqual({ call: 'ui.toast', text: reason })
  expect(await pane.find({ type: 'Text', text: reason })).toBeDefined()
  expect((await pane.find({ type: 'Button', key: 'autocompact' }))?.text).toContain('ON')
  await pane.unmount()
})

test('the Pane still offers Autocompact and the Advisor when usage is not available, but no threshold picker', async ($, on) => {
  fakeEngine(on, { isUsageUnavailable: true, advisorModel: 'opus' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Button', key: 'autocompact' })).toBeDefined()
  expect(await chosenIn(ui, 'advisor')).toBe('Opus')
  expect(await ui.find({ type: 'Select', key: 'threshold' })).toBeUndefined()
  await ui.unmount()
})

test('Claude Code\'s words about a rejected change are gone after the next turn', async ($, on) => {
  const rejection = 'Opus cannot advise a main model that ranks above it.'
  fakeEngine(on, { advisorModel: 'sonnet', advisorRejection: rejection })
  await startSession($)
  const pane = await $.ui.mount(PANE)
  await pane.select({ key: 'advisor', value: 'opus' })
  expect(await pane.find({ type: 'Text', text: rejection })).toBeDefined()

  await $.session.measure(measured(10))

  expect(await pane.find({ type: 'Text', text: rejection })).toBeUndefined()
  await pane.unmount()
})

test('the Pane offers its controls on a session the Mod joined after it started', async ($, on) => {
  fakeEngine(on, { window: 1_000_000 })
  const ui = await $.ui.mount(PANE)

  expect(await optionsOf(ui, 'threshold')).toContain('500k (compacts at ~467k)')
  await ui.unmount()
})

test('tapping Autocompact works on a session the Mod joined after it started', async ($, on) => {
  const engine = fakeEngine(on)
  const ui = await $.ui.mount(PANE)

  await ui.press({ key: 'autocompact' })

  expect(engine.calls).toContainEqual({
    call: 'config.set',
    key: 'autoCompact',
    value: false,
  })
  expect((await ui.find({ type: 'Button', key: 'autocompact' }))?.text).toContain('OFF')
  await ui.unmount()
})

// On the desktop app `/advisor` changes the Advisor for this session only and
// leaves the saved setting alone, so the Mod must not read the setting back.
test('on desktop, an Advisor model picked in the Pane stays shown, though the saved setting is unchanged', async ($, on) => {
  const engine = fakeEngine(on)
  await startSession($)
  const pane = await $.ui.mount(PANE)

  await pane.select({ key: 'advisor', value: 'opus' })
  await $.session.measure(measured(10))

  expect(engine.state.advisorModel).toBeUndefined()
  expect(await chosenIn(pane, 'advisor')).toBe('Opus')
  await pane.unmount()
})

test('typing /advisor opus shows in the Pane at once, with no turn', async ($, on) => {
  fakeEngine(on)
  await startSession($)
  const ui = await $.ui.mount(PANE)

  await $.command.run(typed('advisor', 'opus'))

  expect(await chosenIn(ui, 'advisor')).toBe('Opus')
  await ui.unmount()
})

test('typing /advisor off after Opus shows Off in the Pane', async ($, on) => {
  fakeEngine(on, { advisorModel: 'opus' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  await $.command.run(typed('advisor', 'off'))

  expect(await chosenIn(ui, 'advisor')).toBe('Off')
  await ui.unmount()
})

test('typing /advisor alone, which only asks, changes nothing in the Pane', async ($, on) => {
  fakeEngine(on, { advisorModel: 'opus' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  await $.command.run(typed('advisor', ''))

  expect(await chosenIn(ui, 'advisor')).toBe('Opus')
  await ui.unmount()
})

test('a typed /advisor that Claude Code rejects leaves the Pane as it was', async ($, on) => {
  fakeEngine(on, { advisorModel: 'opus', advisorRejection: 'Sonnet cannot advise Opus.' })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  await $.command.run(typed('advisor', 'sonnet'))

  expect(await chosenIn(ui, 'advisor')).toBe('Opus')
  await ui.unmount()
})

test('typing /autocompact 500000 shows in the Pane at once, with no turn', async ($, on) => {
  fakeEngine(on, { window: 1_000_000 })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  await $.command.run(typed('autocompact', '500000'))

  expect(await chosenIn(ui, 'threshold')).toBe('500k (compacts at ~467k)')
  await ui.unmount()
})

// The Pane opens when the person asks for it, never by itself: a desktop app
// without widgets would open it full size beside every new chat.
test('starting a session opens no Pane by itself', async ($, on) => {
  const engine = fakeEngine(on)
  await startSession($)

  await $.session.measure(measured(10))

  expect(paneOpens(engine.calls)).toEqual([])
})

// The desktop app keeps an `/advisor` change for one session, so the Mod
// remembers the Advisor model and sets it again when the next session starts.
const advisorRuns = (calls: Call[]) =>
  calls.filter(one => one.call === 'command.run' && one.command === 'advisor')

test('an Advisor model picked in one session is set again when the next one starts', async ($, on) => {
  const engine = fakeEngine(on)
  await startSession($)
  const pane = await $.ui.mount(PANE)
  await pane.select({ key: 'advisor', value: 'opus' })
  await pane.unmount()

  // The next session: the desktop app has forgotten its session-only change.
  engine.state.sessionAdvisor = undefined
  engine.calls.length = 0
  await startSession($)

  expect(advisorRuns(engine.calls)).toEqual([
    { call: 'command.run', command: 'advisor', args: 'opus' },
  ])
  const next = await $.ui.mount(PANE)
  expect(await chosenIn(next, 'advisor')).toBe('Opus')
  await next.unmount()
})

test('an Advisor model typed in one session is set again when the next one starts', async ($, on) => {
  const engine = fakeEngine(on)
  await startSession($)
  await $.command.run(typed('advisor', 'sonnet'))

  engine.state.sessionAdvisor = undefined
  engine.calls.length = 0
  await startSession($)

  expect(advisorRuns(engine.calls)).toEqual([
    { call: 'command.run', command: 'advisor', args: 'sonnet' },
  ])
})

test('Off picked in one session is set again when the next one starts, over a saved Advisor', async ($, on) => {
  const engine = fakeEngine(on, { advisorModel: 'opus', stored: { advisor: 'off' } })

  await startSession($)

  expect(advisorRuns(engine.calls)).toEqual([
    { call: 'command.run', command: 'advisor', args: 'off' },
  ])
})

test('with nothing remembered, starting a session runs no /advisor', async ($, on) => {
  const engine = fakeEngine(on, { advisorModel: 'opus' })

  await startSession($)

  expect(advisorRuns(engine.calls)).toEqual([])
})

test('a remembered Advisor that matches the saved setting is not set again', async ($, on) => {
  const engine = fakeEngine(on, { advisorModel: 'opus', stored: { advisor: 'opus' } })

  await startSession($)

  expect(advisorRuns(engine.calls)).toEqual([])
})

test('a rejected Advisor model is not remembered', async ($, on) => {
  const engine = fakeEngine(on, { advisorRejection: 'Sonnet cannot advise Opus.' })
  await startSession($)
  await $.command.run(typed('advisor', 'sonnet'))

  engine.calls.length = 0
  await startSession($)

  expect(advisorRuns(engine.calls)).toEqual([])
})
