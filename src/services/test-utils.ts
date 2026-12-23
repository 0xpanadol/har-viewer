/** Lets everything that is due happen, but takes much less time than a timer does. */
export function nextTurn(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })
}

/** Waits for work that nothing else tells the end of. Counts turns, since a busy computer runs out of time. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 40; turn++) await nextTurn()
}
