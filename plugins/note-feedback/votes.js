// Initial votes retain their original paths. The nth switch has its own
// path so switching back within one analytics session is counted too.
export function voteEvent(choice, changes) {
  return changes ? "edit-" + changes + "-" + choice : choice
}

export async function tallyVotes(count) {
  const result = { up: 0, down: 0 }
  for (const initial of ["up", "down"]) {
    let choice = initial
    let remaining = await count(voteEvent(initial, 0))
    // Everyone who changed n times also changed n-1 times. Count only
    // the voters who stopped at each step, even if counters are cached.
    for (let n = 1; remaining > 0; n++) {
      const next = choice === "up" ? "down" : "up"
      const switched = Math.min(remaining, await count(voteEvent(next, n)))
      result[choice] += remaining - switched
      remaining = switched
      choice = next
    }
  }
  return result
}
