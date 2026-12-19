export type EventHandler<TPayload> = (payload: TPayload) => void;

/**
 * Type-safe synchronous event bus with zero allocation on emit().
 */
export class EventBus<TEvents extends { [K in keyof TEvents]: unknown }> {
  private readonly listeners = new Map<keyof TEvents, EventHandler<unknown>[]>();

  on<K extends keyof TEvents>(type: K, handler: EventHandler<TEvents[K]>): () => void {
    let list = this.listeners.get(type);
    if (!list) {
      list = [];
      this.listeners.set(type, list);
    }
    list.push(handler as EventHandler<unknown>);
    return () => this.off(type, handler);
  }

  off<K extends keyof TEvents>(type: K, handler: EventHandler<TEvents[K]>): void {
    const list = this.listeners.get(type);
    if (!list) return;
    const idx = list.indexOf(handler as EventHandler<unknown>);
    if (idx !== -1) {
      list.splice(idx, 1);
    }
  }

  emit<K extends keyof TEvents>(type: K, payload: TEvents[K]): void {
    const list = this.listeners.get(type);
    if (!list || list.length === 0) return;
    for (let i = 0; i < list.length; i++) {
      list[i]!(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
