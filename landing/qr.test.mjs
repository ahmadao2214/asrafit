import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import pngjs from 'pngjs'
import { ACCESS_CONFIG } from './config.mjs'
import { encodeQr, renderQrSvg } from './qr.mjs'

test('encodes short and long URLs into valid ISO/IEC 18004 matrices with finder & timing patterns', () => {
  const samples = [
    'https://asrafit-beta.vercel.app/?ref=gym-flyer',
    'https://testflight.apple.com/join/AbCdEfGh',
    'https://asrafit-web-beta.vercel.app/?ref=desktop-qr&utm_source=landing&utm_medium=beta-on-ramp',
    'https://asrafit-beta.vercel.app/' + 'a'.repeat(160), // Exercises V9/V10 + version info bits
  ]

  for (const url of samples) {
    const qr = encodeQr(url)
    assert.equal(qr.size, qr.version * 4 + 17)
    assert.equal(qr.modules.length, qr.size)

    // Top-left 7x7 finder outer border must all be dark
    for (let i = 0; i < 7; i++) {
      assert.equal(qr.modules[0][i], 1)
      assert.equal(qr.modules[6][i], 1)
      assert.equal(qr.modules[i][0], 1)
      assert.equal(qr.modules[i][6], 1)
    }
    // Dark module at (4*version + 9, 8)
    assert.equal(qr.modules[qr.size - 8][8], 1)
    // Horizontal & vertical timing patterns alternate starting dark at index 8
    for (let i = 8; i < qr.size - 8; i++) {
      assert.equal(qr.modules[6][i], i % 2 === 0 ? 1 : 0)
      assert.equal(qr.modules[i][6], i % 2 === 0 ? 1 : 0)
    }
  }
})

test('renderQrSvg returns an accessible crisp SVG with escaped attributes', () => {
  const svg = renderQrSvg('https://asrafit-beta.vercel.app/?ref=gym-flyer&x=1', {
    size: 200,
    label: 'Scan for AsraFit & beta',
  })
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'))
  assert.ok(svg.includes('role="img"'))
  assert.ok(svg.includes('aria-label="Scan for AsraFit &amp; beta"'))
  assert.ok(svg.includes('width="200" height="200"'))
  assert.ok(svg.includes('<path d="M'))
  assert.ok(svg.endsWith('</svg>'))
})

test('rejects empty and oversized payloads cleanly', () => {
  assert.throws(() => encodeQr(''), TypeError)
  assert.throws(() => encodeQr('x'.repeat(250)), RangeError)
})

test('one desktop QR opens the mobile choices and preserves the three direct links', () => {
  const home = readFileSync(join(__dirname, 'index.html'), 'utf8')
  const installs = JSON.parse(home.match(/^const installs=(.*);$/m)[1])
  const qr = JSON.parse(home.match(/^const qr=(.*);$/m)[1])
  assert.equal(
    qr,
    renderQrSvg('https://asrafit-beta.vercel.app/#access', { label: 'Open AsraFit on your phone' })
  )
  const expected = {
    web: 'https://asrafit-web-beta.vercel.app/',
    ios: 'https://testflight.apple.com/join/S2DahGvr',
    android: 'https://expo.dev/artifacts/eas/cqHwNxYbh3F75mEGxjFcihrRyGuuOCdYb44OX9eLNTY.apk',
  }
  for (const [channel, url] of Object.entries(expected)) {
    assert.equal(ACCESS_CONFIG.channels[channel].url, url)
    assert.equal(installs[channel][3], url)
  }
})

test('the SVG and PNG flyer both encode the gym referral, including the quiet zone', () => {
  const url = 'https://asrafit-beta.vercel.app/?ref=gym-flyer'
  const svg = readFileSync(join(__dirname, 'assets/flyer-qr.svg'), 'utf8').trim()
  assert.equal(
    svg,
    renderQrSvg(url, {
      size: 512,
      className: 'flyer-qr',
      label: `AsraFit gym flyer QR code (${url})`,
    })
  )
  const { width, height, data } = pngjs.PNG.sync.read(
    readFileSync(join(__dirname, 'assets/flyer-qr.png'))
  )
  assert.equal(width, height)
  const { size, modules } = encodeQr(url)
  const center = (i) => Math.floor(((i + 4.5) * width) / (size + 8))
  for (let y = -4; y < size + 4; y++) {
    for (let x = -4; x < size + 4; x++) {
      const pixel = data.readUInt32BE((center(y) * width + center(x)) * 4)
      assert.equal(pixel, modules[y]?.[x] ? 0x0b1220ff : 0xffffffff)
    }
  }
})
