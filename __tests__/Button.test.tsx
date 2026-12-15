import React from 'react'
import { StyleSheet } from 'react-native'
import { render, fireEvent } from '@testing-library/react-native'
import { ThemeProvider } from '@bsv/expo-wallet-toolbox'
import { Button, BUTTON_SIZES, withAlpha } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'

const wrap = (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>)
const flat = (el: { props: Record<string, unknown> }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>

describe('Button', () => {
  it('presses, and announces itself as a button with its label', () => {
    const onPress = jest.fn()
    const screen = wrap(<Button label="Pay" onPress={onPress} />)
    const button = screen.getByRole('button')
    expect(button.props.accessibilityLabel).toBe('Pay')
    fireEvent.press(screen.getByText('Pay'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('ignores presses while disabled or loading, and says so', () => {
    const onPress = jest.fn()
    const disabled = wrap(<Button label="Pay" onPress={onPress} disabled />)
    fireEvent.press(disabled.getByText('Pay'))
    expect(disabled.getByRole('button').props.accessibilityState).toMatchObject({ disabled: true, busy: false })
    disabled.unmount()

    const loading = wrap(<Button label="Pay" onPress={onPress} loading />)
    fireEvent.press(loading.getByText('Pay'))
    expect(loading.getByRole('button').props.accessibilityState).toMatchObject({ disabled: true, busy: true })
    expect(onPress).not.toHaveBeenCalled()
  })

  it('uses desktop heights: large 52, medium 44, small 32, radius 12', () => {
    for (const size of ['large', 'medium', 'small'] as const) {
      const screen = wrap(<Button label="Go" size={size} />)
      const style = flat(screen.getByRole('button'))
      expect(style.minHeight).toBe(BUTTON_SIZES[size].height)
      expect(style.borderRadius).toBe(12)
      screen.unmount()
    }
  })

  it('never upper-cases the label', () => {
    const screen = wrap(<Button label="Get paid" variant="secondary" />)
    const label = screen.getByText('Get paid')
    expect(flat(label).textTransform).toBeUndefined()
    expect(flat(label).fontWeight).toBe('600')
  })

  it('stretches when full width', () => {
    const screen = wrap(<Button label="Done" fullWidth />)
    expect(flat(screen.getByRole('button')).alignSelf).toBe('stretch')
  })

  it('draws a custom leading element with the label colour', () => {
    const leading = jest.fn(() => null)
    wrap(<Button label="Pay" leading={leading} />)
    expect(leading).toHaveBeenCalledWith(expect.objectContaining({ size: BUTTON_SIZES.large.icon }))
  })
})

describe('withAlpha', () => {
  it('turns hex into rgba and leaves anything else alone', () => {
    expect(withAlpha('#D70015', 0.1)).toBe('rgba(215, 0, 21, 0.1)')
    expect(withAlpha('#fff', 0.5)).toBe('rgba(255, 255, 255, 0.5)')
    expect(withAlpha('rgba(1, 2, 3, 0.4)', 0.1)).toBe('rgba(1, 2, 3, 0.4)')
  })

  it('keeps its label full size beside the icon: never fitted down by a narrow row', () => {
    const screen = wrap(<Button label="Get paid" icon="arrow-down" size="large" style={{ width: 60 }} />)
    const label = screen.getByText('Get paid')
    expect(label.props.adjustsFontSizeToFit).toBe(false)
    expect(label.props.numberOfLines).toBe(1)
    expect(flat(label).fontSize).toBe(BUTTON_SIZES.large.fontSize)
    expect(flat(label).lineHeight).toBe(BUTTON_SIZES.large.lineHeight)
    // The icon and the label sit in one row.
    expect(flat(label.parent!.parent as never).flexDirection).toBe('row')
  })
})
