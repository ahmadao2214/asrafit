/** MSB-first bit reader for the .wfm body. Every read past the end throws. */
export class BitReader {
  private pos = 0 // bit position
  private readonly end: number

  constructor(
    private readonly bytes: Uint8Array,
    startByte: number
  ) {
    this.pos = startByte * 8
    this.end = bytes.length * 8
  }

  bit(): number {
    if (this.pos >= this.end) throw new Error('wfm: file is truncated')
    const b = (this.bytes[this.pos >> 3] >> (7 - (this.pos & 7))) & 1
    this.pos++
    return b
  }

  bits(count: number): number {
    let v = 0
    for (let i = 0; i < count; i++) v = v * 2 + this.bit()
    return v
  }

  /** Exp-Golomb, order 0. */
  ue(): number {
    let zeros = 0
    while (this.bit() === 0) {
      if (++zeros > 40) throw new Error('wfm: corrupt Exp-Golomb code')
    }
    return 2 ** zeros + this.bits(zeros) - 1
  }

  se(): number {
    return unzigzag(this.ue())
  }

  /** Exp-Golomb of order k. */
  ueK(k: number): number {
    const hi = this.ue()
    return hi * 2 ** k + this.bits(k)
  }

  seK(k: number): number {
    return unzigzag(this.ueK(k))
  }

  rice(k: number): number {
    let q = 0
    while (this.bit() === 1) {
      if (++q > 1 << 20) throw new Error('wfm: corrupt Rice code')
    }
    return q * 2 ** k + this.bits(k)
  }
}

export const unzigzag = (v: number): number => (v % 2 === 0 ? v / 2 : -(v + 1) / 2)
