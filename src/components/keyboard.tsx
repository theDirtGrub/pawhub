// Keeps the focused input visible above the on-screen keyboard.
//
// Android apps now draw edge-to-edge, so the window no longer shrinks when the
// keyboard opens (Samsung keyboard included) and the keyboard simply covers the
// bottom of the screen. Instead of relying on the OS, we measure how much of
// our container the keyboard actually overlaps, pad by exactly that much, and
// scroll the focused field into view. Measuring overlap (not raw keyboard
// height) means it also behaves on devices that do still resize the window.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';

const SHOW = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const HIDE = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
export type ViewRef = React.ComponentRef<typeof View>;
const MARGIN = 24; // breathing room between the field and the keyboard

type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };

/** How many px of `ref`'s view the keyboard covers (0 when hidden). */
export function useKeyboardOverlap(ref: React.RefObject<ViewRef | null>) {
  const [overlap, setOverlap] = useState(0);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);

  useEffect(() => {
    const show = Keyboard.addListener(SHOW, (e: KeyboardEvent) => {
      const top = e.endCoordinates.screenY;
      setKeyboardTop(top);
      ref.current?.measureInWindow((_x, y, _w, h) => setOverlap(Math.max(0, y + h - top)));
    });
    const hide = Keyboard.addListener(HIDE, () => {
      setKeyboardTop(null);
      setOverlap(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [ref]);

  return { overlap, keyboardTop };
}

const RevealContext = createContext<(() => void) | null>(null);

/** Call from an input's onFocus so it scrolls into view if the keyboard is already open. */
export function useRevealOnFocus() {
  return useContext(RevealContext);
}

/**
 * Drop-in ScrollView replacement for forms. Pads its content by the keyboard
 * overlap and scrolls the focused TextInput above the keyboard.
 */
export function KeyboardAwareScrollView({
  children,
  contentContainerStyle,
  onScroll,
  wrapperStyle,
  padForKeyboard = true,
  ...rest
}: ScrollViewProps & {
  children: React.ReactNode;
  wrapperStyle?: StyleProp<ViewStyle>;
  /** false when a parent already lifts this view above the keyboard (e.g. Sheet). */
  padForKeyboard?: boolean;
}) {
  const wrapper = useRef<ViewRef>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const { overlap, keyboardTop } = useKeyboardOverlap(wrapper);

  const reveal = useCallback(() => {
    if (keyboardTop == null) return;
    // Wait a frame so padding/layout from the keyboard opening has applied.
    setTimeout(() => {
      const input = TextInput.State.currentlyFocusedInput() as unknown as Measurable | null;
      input?.measureInWindow((_x, y, _w, h) => {
        const hiddenBy = y + h + MARGIN - keyboardTop;
        const aboveTop = y < 80 ? 80 - y : 0; // don't push it under the header either
        if (hiddenBy > 0) scroll.current?.scrollTo({ y: offset.current + hiddenBy, animated: true });
        else if (aboveTop > 0) scroll.current?.scrollTo({ y: Math.max(0, offset.current - aboveTop), animated: true });
      });
    }, 60);
  }, [keyboardTop]);

  // When the keyboard appears, bring the field that opened it into view.
  useEffect(() => {
    if (keyboardTop != null) reveal();
  }, [keyboardTop, overlap, reveal]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
    onScroll?.(e);
  };

  return (
    <RevealContext.Provider value={reveal}>
      <View ref={wrapper} style={wrapperStyle ?? { flex: 1 }} collapsable={false}>
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
          scrollEventThrottle={16}
          {...rest}
          onScroll={handleScroll}
          contentContainerStyle={[contentContainerStyle, { paddingBottom: ((contentContainerStyle as { paddingBottom?: number })?.paddingBottom ?? 0) + (padForKeyboard ? overlap : 0) }]}
        >
          {children}
        </ScrollView>
      </View>
    </RevealContext.Provider>
  );
}
