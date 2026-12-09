// What an automated check can read and drive: the game-state hook on window.game.
// The game is played by tapping cards, so press() maps keys to taps:
//
//   window.game         scene, state, press(code), hold(code, on), step(n, draw)
//   ?manual=1           the loop does not run; only step() moves the game
//   ?seed=<n>           the month's seed (already read by the game itself)
//
// Players never see any of it.

/** The hook the checks call, as window.game. */
export interface GameHook {
  /** The screen on show: title, morning, card, note, evening, end or menu. */
  readonly scene: string
  /** The month in progress (RunState), or null before one starts. */
  readonly state: unknown
  /**
   * A key (a KeyboardEvent.code) goes down once:
   * Digit1..Digit4 pick that option on the card on show; Enter or Space press the screen's
   * main button (start, start the day, continue, sleep); Escape opens the menu.
   */
  press(code: string): void
  /** No key is held in this game; kept for the hook's shape. */
  hold(code: string, on: boolean): void
  /** Runs n frames of 1/60 s (money ticker, family animation), then draws unless draw is false. */
  step(n?: number, draw?: boolean): void
  /** Read-only ambience state: scene key asked for, key actually playing, ambience bus gain (0 = muted). */
  readonly ambience?: AmbienceView
}

/** What a check can read about the scene ambience. */
export interface AmbienceView { scene: string | null; playing: string | null; bus: number; context: string }

declare global {
  interface Window {
    game?: GameHook
  }
}

/** True when ?manual=1 is in the address: the loop does not run. */
export const manual = new URLSearchParams(location.search).get('manual') === '1'

/** What the hook needs from the game, injected so the hook holds no game logic. */
export interface HookTarget {
  screen(): string
  state(): unknown
  press(code: string): void
  frame(seconds: number, draw: boolean): void
  ambience?(): AmbienceView
}

/** Builds the hook over a target. */
export function createHook(target: HookTarget): GameHook {
  return {
    get scene() { return target.screen() },
    get state() { return target.state() },
    get ambience() { return target.ambience?.() },
    press: code => target.press(code),
    hold: () => {},
    step: (n = 1, draw = true) => {
      for (let i = 0; i < n; i++) target.frame(1 / 60, draw && i === n - 1)
    },
  }
}

/** Puts the hook on window.game. */
export function install(hook: GameHook): void {
  window.game = hook
}
