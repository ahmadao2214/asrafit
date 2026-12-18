import appJson from '../../app.json'
import appConfig, { iosConfig } from '../../app.config'

const ENTITLEMENT = 'com.apple.developer.applesignin'
const original = process.env.EXPO_PUBLIC_APPLE_SIGN_IN

afterEach(() => {
  if (original === undefined) delete process.env.EXPO_PUBLIC_APPLE_SIGN_IN
  else process.env.EXPO_PUBLIC_APPLE_SIGN_IN = original
})

const resolve = () =>
  appConfig({
    config: appJson.expo,
    projectRoot: '',
    staticConfigPath: null,
    packageJsonPath: null,
  } as never)

describe('Sign in with Apple entitlement', () => {
  it('leaves it out when the build keeps Apple sign-in off, as the checked-in profiles do', () => {
    process.env.EXPO_PUBLIC_APPLE_SIGN_IN = '0'
    expect(Object.keys(resolve().ios?.entitlements ?? {})).toEqual([])
    delete process.env.EXPO_PUBLIC_APPLE_SIGN_IN
    expect(Object.keys(resolve().ios?.entitlements ?? {})).toEqual([])
  })

  it('asks for it when the build offers Apple sign-in', () => {
    process.env.EXPO_PUBLIC_APPLE_SIGN_IN = '1'
    expect(resolve().ios?.entitlements?.[ENTITLEMENT]).toEqual(['Default'])
  })

  it('keeps the rest of the iOS config and other entitlements', () => {
    const ios = { bundleIdentifier: 'x', entitlements: { [ENTITLEMENT]: ['Default'], other: true } }
    expect(iosConfig(ios, '0')).toEqual({ bundleIdentifier: 'x', entitlements: { other: true } })
    expect(iosConfig(ios, '1')).toBe(ios)
    expect(iosConfig(undefined, '0')).toBeUndefined()
  })
})
