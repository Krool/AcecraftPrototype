import Phaser from 'phaser'

const GLOW_KEY = 'roguecraft_soft_glow'

/**
 * Soft additive glow drawn behind pooled objects (player bullets, pickups).
 * Rather than one glow per pooled object (hundreds of idle images), this keeps a small
 * hard-capped pool of Images and, each frame, parks one under each active object.
 * Nothing here touches the objects' own pooling or the disabled trail/flash particles.
 */
export class GlowLayer {
  private images: Phaser.GameObjects.Image[] = []

  constructor(
    private scene: Phaser.Scene,
    private cap: number,
    private scale: number,
    private alpha: number,
    private tint: number,
    /** Fixed depth; when omitted, one below the first object it is parked under. */
    private depth?: number
  ) {
    GlowLayer.ensureTexture(scene)
  }

  /** Baked radial falloff. pixelArt:true makes textures NEAREST by default, which bands a
   *  gradient into rings, so this one texture is switched to LINEAR to stay soft. */
  private static ensureTexture(scene: Phaser.Scene) {
    if (scene.textures.exists(GLOW_KEY)) return
    const size = 64
    const tex = scene.textures.createCanvas(GLOW_KEY, size, size)
    if (!tex) return
    const ctx = tex.getContext()
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    tex.refresh()
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR)
  }

  /** Park a glow under each active, visible child (up to the cap); hide the rest. */
  sync(children: Phaser.GameObjects.GameObject[]) {
    let used = 0
    for (let i = 0; i < children.length && used < this.cap; i++) {
      const c = children[i] as Phaser.GameObjects.Text
      if (!c.active || !c.visible || c.x < -500) continue
      let img = this.images[used]
      if (!img) {
        img = this.scene.add.image(0, 0, GLOW_KEY)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(this.alpha)
          .setTint(this.tint)
          .setScale(this.scale)
          .setDepth(this.depth ?? c.depth - 1) // once: a depth change queues a display-list sort
        this.images.push(img)
      }
      img.setPosition(c.x, c.y).setVisible(true)
      used++
    }
    for (let j = used; j < this.images.length; j++) {
      if (!this.images[j].visible) break
      this.images[j].setVisible(false)
    }
  }
}
