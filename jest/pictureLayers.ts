import { StyleSheet } from 'react-native'
import type { ReactTestInstance } from 'react-test-renderer'
import { STRIP_ATHLETES, STRIP_LAYERS, stripCell, stripSize } from '../lib/exercisePictureStrip'

/** The layers an ExercisePicture draws, bottom first: the file, whose still, which layer, the tint. */
export const pictureLayers = (tile: ReactTestInstance) =>
  tile
    .findAll((node) => (node.type as unknown) === 'Image' && node.props.source?.testUri)
    .map((node) => {
      const { left, top, width, tintColor } = StyleSheet.flatten(node.props.style)
      const size = (width as number) / stripSize(1).width
      const cell = STRIP_ATHLETES.flatMap((athlete) =>
        STRIP_LAYERS.map((layer) => ({ athlete, layer, ...stripCell(athlete, layer, size) }))
      ).find((at) => Math.abs(at.left + left) < 0.01 && Math.abs(at.top + top) < 0.01)
      return [node.props.source.testUri.split('/').pop(), cell?.athlete, cell?.layer, tintColor]
    })
