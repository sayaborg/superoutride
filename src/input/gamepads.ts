/**
 * One connection of a gamepad, from its first reading until it is gone: its `gamepad` as last read. A gamepad connected
 * again is another connection, so what a reader keeps for a connection never outlives it.
 */
export interface GamepadConnection {
  readonly gamepad: Gamepad;
}

/**
 * The page's one reader of gamepads: `read()` reads the connected standard-mapping gamepads once for a fixed step, and
 * menu commands and driving input both use that reading (`connections`) until the next. It alone says where a connection
 * ends: at the browser's `gamepaddisconnected`, however soon the gamepad is back, and when a read lacks the gamepad or
 * finds another in its place. Empty before the first read, without the Gamepad API, and once the browser has refused it
 * (a permissions policy's `SecurityError`, for the page's life). Any other failure of the read is thrown.
 */
export class GamepadReading {
  private current: ReadonlyMap<number, { gamepad: Gamepad }> = new Map();
  private readonly ended = new Set<number>();
  private refused = false;

  constructor(private readonly target: Window) {
    target.addEventListener('gamepaddisconnected', (event) => this.ended.add(event.gamepad.index));
  }

  /** Read the gamepads for this fixed step. */
  read(): void {
    const navigator = this.target.navigator;
    if (this.refused || typeof navigator?.getGamepads !== 'function') return;
    let pads: (Gamepad | null)[];
    try {
      pads = navigator.getGamepads();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error;
      this.refused = true;
      pads = [];
    }
    const next = new Map<number, { gamepad: Gamepad }>();
    for (const gamepad of pads) {
      if (!gamepad?.connected || gamepad.mapping !== 'standard') continue;
      const { index, id } = gamepad;
      const known = this.ended.has(index) ? undefined : this.current.get(index);
      const connection = known?.gamepad.id === id ? known : { gamepad };
      connection.gamepad = gamepad;
      next.set(index, connection);
    }
    this.current = next;
    this.ended.clear();
  }

  /** The gamepads of the latest read, by their connections. */
  get connections(): readonly GamepadConnection[] {
    return [...this.current.values()];
  }
}
