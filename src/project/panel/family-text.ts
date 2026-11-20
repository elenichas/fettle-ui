/**
 * A family finding as a person would say it. Stored (and read by the Audit and the markers) as
 * "Consistency: Card uses: this one has border border-border for its border; 4 of 6 have its own border.", where
 * "its own" means the component's built-in look, with no classes of that kind added: say that plainly instead.
 */
export function familyText(text: string): string {
  const m = /^Consistency: (.+?): this one has (.+?) for its (\w+); (\d+) of (\d+) have (.+?)\.?$/.exec(text)
  if (!m) return text.replace(/^Consistency: /, "")
  const [, label, value, prop, agree, of, majority] = m
  const component = /^(.+) uses$/.exec(label)?.[1]
  const own = (v: string) => v === `its own ${prop}`
  if (component) {
    const mine = own(value) ? `keeps the ${component}'s own ${prop}` : `has “${value}” for its ${prop}`
    const theirs = own(majority) ? `keep the ${component}'s own ${prop} and add no ${prop} classes` : `use “${majority}”`
    return `This ${component} ${mine}, but ${agree} of the ${of} ${component}s in the app ${theirs}.`
  }
  return `${label}: this one has “${value}” for its ${prop}, but ${agree} of the ${of} like it have “${majority}”.`
}
