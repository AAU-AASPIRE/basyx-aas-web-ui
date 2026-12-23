/** A connection several sections of a page share: open while anyone uses it. Opening and closing take turns,
 * so a section that leaves while it is being opened (and one that comes right after) leaves no second
 * connection behind. ``open`` gives what closes it; ``failed`` is told why it did not open. */
export function sharedConnection (failed: (why: unknown) => void) {
  let users = 0
  let open: (() => Promise<() => unknown>) | undefined
  let close: (() => unknown) | undefined
  let turn: Promise<void> = Promise.resolve()

  async function settle () {
    if (users > 0 && !close && open) {
      close = await open()
    } else if (users === 0 && close) {
      const end = close
      close = undefined
      await end()
    }
  }
  function next (): Promise<void> {
    turn = turn.then(settle).catch(failed)
    return turn
  }
  return {
    enter (how: () => Promise<() => unknown>) {
      users++
      open = how
      return next()
    },
    leave () {
      users--
      return next()
    },
    /** Tried again: opened if it is not, or anew if it was lost (``lost``). */
    again (lost: boolean) {
      if (lost && close) {
        const end = close
        close = undefined
        turn = turn.then(async () => {
          await end()
        }).catch(() => {}) // (it is gone: nothing to close)
      }
      return next()
    },
    get isOpen () {
      return close !== undefined
    },
  }
}
