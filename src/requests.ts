/** Keep one current assist per paragraph. A late reply may outlive its fetch. */
export class ParagraphRequests {
  private active = new Map<string, { controller: AbortController; automatic: boolean }>()

  start(id: string, automatic: boolean): AbortSignal {
    this.cancel(id)
    const controller = new AbortController()
    this.active.set(id, { controller, automatic })
    return controller.signal
  }

  finish(id: string, signal: AbortSignal) {
    if (this.active.get(id)?.controller.signal === signal) this.active.delete(id)
  }

  cancel(id: string) {
    const request = this.active.get(id)
    this.active.delete(id)
    request?.controller.abort()
  }

  cancelAutomatic() {
    const cancelled: string[] = []
    for (const [id, request] of this.active) {
      if (!request.automatic) continue
      this.cancel(id)
      cancelled.push(id)
    }
    return cancelled
  }

  cancelAll() {
    for (const id of this.active.keys()) this.cancel(id)
  }
}
