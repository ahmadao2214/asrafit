import barlow600 from '@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.ttf?url'
import barlow700 from '@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf?url'
import barlow800 from '@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.ttf?url'
import bebasNeue from '@expo-google-fonts/bebas-neue/400Regular/BebasNeue_400Regular.ttf?url'
import jakarta400 from '@expo-google-fonts/plus-jakarta-sans/400Regular/PlusJakartaSans_400Regular.ttf?url'
import jakarta500 from '@expo-google-fonts/plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf?url'
import jakarta600 from '@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf?url'
import jakarta700 from '@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf?url'

interface FontFaceFile {
  /** CSS family name the face registers under. */
  family: string
  /** The font file's URL, from a `?url` import. */
  url: string
}

/**
 * The app's own font families, under the names tamagui.config.ts gives them
 * (app/_layout.tsx loads the same files with expo-font on device), so
 * components render in their real faces.
 */
const APP_FACES: FontFaceFile[] = [
  { family: 'BebasNeue', url: bebasNeue },
  { family: 'BarlowCondensedSemiBold', url: barlow600 },
  { family: 'BarlowCondensedBold', url: barlow700 },
  { family: 'BarlowCondensedExtraBold', url: barlow800 },
  { family: 'PlusJakartaSans', url: jakarta400 },
  { family: 'PlusJakartaSansMedium', url: jakarta500 },
  { family: 'PlusJakartaSansSemiBold', url: jakarta600 },
  { family: 'PlusJakartaSansBold', url: jakarta700 },
]

let loaded: Promise<void> | null = null

/** Loads the app's faces once, before the first story renders. */
export function loadFonts(): Promise<void> {
  if (!loaded) {
    loaded = Promise.all(
      APP_FACES.map((face) => {
        // Each file registers as its own family at weight 400, as expo-font does.
        const fontFace = new FontFace(face.family, `url(${face.url})`, { weight: '400' })
        document.fonts.add(fontFace)
        return fontFace.load()
      })
    ).then(() => undefined)
  }
  return loaded
}
