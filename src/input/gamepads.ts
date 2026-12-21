/**
 * The page's one reader of gamepads: `read()` reads the connected standard-mapping gamepads once for a fixed step, and
 * menu commands and driving input both use that reading (`gamepads`) until the next. Empty before the first read,
 * without the Gamepad API, and once the browser has refused it (a permissions policy's `SecurityError`, for the page's
 * life); a gamepad disconnected is absent from the read and one reconnected present again. Any other failure of the
 * read is thrown.
 */
export class GamepadReading {
  private current: readonly Gamepad[] = [];
  private refused = false;

  constructor(private readonly target: Window) {}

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
      this.current = [];
      return;
    }
    this.current = pads.filter(
      (gamepad): gamepad is Gamepad => gamepad !== null && gamepad.connected && gamepad.mapping === 'standard',
    );
  }

  /** The gamepads of the latest read. */
  get gamepads(): readonly Gamepad[] {
    return this.current;
  }
}
