import type Phaser from 'phaser'
/**
 * Screen shake / hit stop settings. Both are suppressed when the OS asks for reduced motion.
 * localStorage key is prefixed with the repo name (all krool.github.io games share one origin).
 */
const SHAKE_KEY = 'roguecraft_screen_shake'

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function isShakeEnabled(): boolean {
  return localStorage.getItem(SHAKE_KEY) !== 'false'
}

export function setShakeEnabled(enabled: boolean): void {
  localStorage.setItem(SHAKE_KEY, enabled.toString())
}

/** True when shake and hit stop may play (setting on and no reduced-motion request). */
export function motionEffectsAllowed(): boolean {
  return isShakeEnabled() && !prefersReducedMotion()
}

/** The one place camera shake happens. */
export function shakeCamera(camera: Phaser.Cameras.Scene2D.Camera, duration: number, intensity: number): void {
  if (!motionEffectsAllowed()) return
  camera.shake(duration, intensity)
}

/** Camera flash, skipped when the OS asks for reduced motion (independent of the shake toggle). */
export function flashCamera(camera: Phaser.Cameras.Scene2D.Camera, ...args: Parameters<Phaser.Cameras.Scene2D.Camera["flash"]>): void {
  if (prefersReducedMotion()) return
  camera.flash(...args)
}
