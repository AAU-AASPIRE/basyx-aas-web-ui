/** ``text`` on the clipboard; whether it is. ``navigator.clipboard`` is there only on https and localhost: over http
 * (the lab server) the selection's own copy is used. */
export async function toClipboard (text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // not allowed: the other way
  }
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  document.body.append(area)
  area.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    area.remove()
  }
}
