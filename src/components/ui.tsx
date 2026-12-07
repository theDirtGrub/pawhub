// UI kit, styled as a markdown file open in a terminal editor: monospace text,
// "# headings", [ bracket ] buttons, [x] checkboxes, `inline code` tags,
// key: value fields, and ASCII bar charts. Colours and font come from
// src/theme.ts so other skins can be swapped in later.
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  Text as RNText,
  TextProps,
  StyleProp,
  StyleSheet,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DATE_FORMAT_LABEL, formatDate, maskDateInput, parseDate, useDateFormat } from '../lib/dates';
import { isValidYmd, todayYmd } from '../lib/util';
import { theme } from '../theme';
import { KeyboardAwareScrollView, useKeyboardOverlap, useRevealOnFocus, ViewRef } from './keyboard';

export { theme };

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * All app text goes through this so it gets the skin's font and colour.
 * Everything displays lowercase (a style choice: stored data keeps its case).
 * Pass keepCase only where capitals genuinely matter.
 */
export function Text({ style, keepCase, ...props }: TextProps & { keepCase?: boolean }) {
  return <RNText {...props} style={[s.text, style, keepCase && { textTransform: 'none' }]} />;
}

export function Screen({ children, scroll = true }: { children: React.ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={[s.screen, { padding: 14 }]}>{children}</View>;
  return (
    <KeyboardAwareScrollView style={s.screen} wrapperStyle={s.screen} contentContainerStyle={{ padding: 14, paddingBottom: 48, gap: 12 }}>
      {children}
    </KeyboardAwareScrollView>
  );
}

/** A bordered panel, like a fenced block in a markdown file. */
export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { borderColor: theme.primary }]}>
        {children}
      </Pressable>
    );
  return <View style={[s.card, style]}>{children}</View>;
}

export function H1({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <Text style={s.h1}>
      <Text style={[s.h1, { color: theme.muted }]}># </Text>
      <Text style={[s.h1, color ? { color } : null]}>{children}</Text>
    </Text>
  );
}
export function H2({ children, right, color }: { children: React.ReactNode; right?: React.ReactNode; color?: string }) {
  return (
    <View style={s.rowBetween}>
      <Text style={[s.h2, { flexShrink: 1 }]}>
        <Text style={[s.h2, { color: theme.muted }]}>## </Text>
        <Text style={[s.h2, color ? { color } : null]}>{children}</Text>
      </Text>
      {right}
    </View>
  );
}
export function Muted({ children, style }: { children: React.ReactNode; style?: object }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}
/** A markdown-style comment line: "// text" */
export function Comment({ children }: { children: React.ReactNode }) {
  return <Text style={s.muted}>{'// '}{children}</Text>;
}

const ICON_GLYPH: Partial<Record<IconName, string>> = {
  add: '+',
  checkmark: '✓',
  'trash-outline': '✗',
  sync: '⟳',
  refresh: '⟳',
};

export function Button({
  title,
  onPress,
  icon,
  variant = 'primary',
  color,
  small,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  color?: string;
  small?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const accent = variant === 'danger' ? theme.danger : (color ?? theme.primary);
  const glyph = icon ? ICON_GLYPH[icon] : undefined;
  const label = `${glyph ? glyph + ' ' : ''}${title.toLowerCase()}`;
  const fg = variant === 'ghost' ? theme.muted : accent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        variant === 'primary' && { borderColor: accent, backgroundColor: accent + '14' },
        variant === 'secondary' && { borderColor: theme.border },
        variant === 'danger' && { borderColor: accent },
        variant === 'ghost' && { borderColor: 'transparent' },
        pressed && { backgroundColor: accent + '33' },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      <Text style={[s.btnText, small && { fontSize: 12 }, { color: fg }]} numberOfLines={1}>
        {variant === 'ghost' ? `$ ${label}` : `[ ${label} ]`}
      </Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, color = theme.text, size = 22 }: { icon: IconName; onPress: () => void; color?: string; size?: number }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} style={({ pressed }) => ({ padding: 4, opacity: pressed ? 0.5 : 1 })}>
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}

/** TextInput that scrolls itself above the keyboard when focused. Use instead of TextInput. */
export function Input(props: TextInputProps) {
  const reveal = useRevealOnFocus();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={theme.muted}
      selectionColor={theme.primary}
      cursorColor={theme.primary}
      {...props}
      placeholder={props.placeholder?.toLowerCase()}
      onFocus={(e) => {
        setFocused(true);
        reveal?.();
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        props.onBlur?.(e);
      }}
      style={[s.input, focused && { borderColor: theme.primary }, props.multiline && { minHeight: 80, textAlignVertical: 'top' }, props.style]}
    />
  );
}

/** Rendered like a YAML key: "label:" */
function FieldLabel({ children }: { children: string }) {
  return <Text style={s.label}>{children.toLowerCase().replace(/\s+/g, '_')}:</Text>;
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>{label}</FieldLabel>
      <Input {...props} />
      {hint ? <Comment>{hint}</Comment> : null}
    </View>
  );
}

/**
 * Date entry in the user's format (MM-DD-YYYY by default; dashes are added as
 * you type). Calls onChange with ISO "YYYY-MM-DD" when the date is valid, or
 * with the raw text while incomplete/invalid, so callers' isValidYmd() checks
 * keep working.
 */
export function DateField({ label, value, onChange, optional }: { label: string; value: string; onChange: (v: string) => void; optional?: boolean }) {
  const fmt = useDateFormat();
  const [text, setText] = useState(() => (isValidYmd(value) ? formatDate(value, fmt) : value));
  const [blurred, setBlurred] = useState(false);
  const parsed = parseDate(text, fmt);
  const invalid = text.length > 0 && !parsed && (text.length >= 10 || blurred);

  const change = (raw: string) => {
    const next = maskDateInput(raw, text);
    setText(next);
    onChange(parseDate(next, fmt) ?? next);
  };

  return (
    <View style={{ gap: 4 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Input
          value={text}
          onChangeText={change}
          onBlur={() => setBlurred(true)}
          placeholder={optional ? `${DATE_FORMAT_LABEL[fmt].toLowerCase()} (optional)` : DATE_FORMAT_LABEL[fmt].toLowerCase()}
          keyboardType="number-pad"
          maxLength={10}
          style={[{ flex: 1 }, invalid && { borderColor: theme.danger }]}
        />
        <Button
          title="Today"
          variant="secondary"
          small
          onPress={() => {
            setText(formatDate(todayYmd(), fmt));
            onChange(todayYmd());
          }}
        />
      </View>
      {invalid && <Text style={{ color: theme.danger, fontSize: 12 }}>! invalid date, use {DATE_FORMAT_LABEL[fmt]}</Text>}
    </View>
  );
}

/** Single-choice options rendered as a markdown task list: [x] picked  [ ] other */
export function Chips<T extends string>({
  options,
  value,
  onChange,
  color = theme.primary,
  labels,
}: {
  options: readonly T[];
  value: T | undefined;
  onChange: (v: T) => void;
  color?: string;
  labels?: Partial<Record<T, string>>;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable key={o} onPress={() => onChange(o)} hitSlop={6} style={{ paddingVertical: 4 }}>
            <Text style={[s.chipText, on && { color }]}>
              {on ? '[x] ' : '[ ] '}
              {(labels?.[o] ?? o).toLowerCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** `inline code` tag */
export function Pill({ text, color = theme.muted }: { text: string; color?: string }) {
  return (
    <View style={[s.pill, { borderColor: color + '66' }]}>
      <Text style={{ color, fontSize: 12 }}>{text}</Text>
    </View>
  );
}

/** Empty state as a little terminal session. */
export function Empty({ title, body, action }: { icon?: IconName; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <View style={s.empty}>
      <Text style={{ color: theme.primary }}>$ ls</Text>
      <Text style={s.muted}>(empty)</Text>
      <Text style={{ color: theme.text, marginTop: 6 }}>{'// '}{title}</Text>
      {body ? <Text style={s.muted}>{'// '}{body}</Text> : null}
      {action ? <View style={{ marginTop: 10, alignSelf: 'flex-start' }}>{action}</View> : null}
    </View>
  );
}

/** Tab-like switcher: | all | favourites |  (active one is highlighted) */
export function Segmented<T extends string>({ options, value, onChange, color = theme.primary }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void; color?: string }) {
  return (
    <View style={s.seg}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} style={[s.segItem, on && { backgroundColor: color }]}>
            <Text style={[s.segText, on && { color: theme.onAccent, fontWeight: '700' }]} numberOfLines={1}>
              {o.label.toLowerCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Bottom-sheet modal used for every add/edit form. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const root = React.useRef<ViewRef>(null);
  const { overlap } = useKeyboardOverlap(root);
  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* The whole sheet rises by exactly the part of the screen the keyboard covers. */}
      <View ref={root} collapsable={false} style={{ flex: 1, paddingBottom: overlap }}>
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: overlap > 0 ? 12 : insets.bottom + 16 }]}>
          <View style={s.rowBetween}>
            <H2>{title}</H2>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={{ color: theme.muted }}>[x]</Text>
            </Pressable>
          </View>
          <KeyboardAwareScrollView padForKeyboard={false} wrapperStyle={{ flexShrink: 1 }} contentContainerStyle={{ gap: 14, paddingVertical: 12 }}>
            {children}
          </KeyboardAwareScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Rating as ★★★☆☆ */
export function Stars({ value, onChange, size = 22 }: { value: number; onChange?: (v: 1 | 2 | 3 | 4 | 5) => void; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: onChange ? 6 : 0 }}>
      {([1, 2, 3, 4, 5] as const).map((n) => (
        <Pressable key={n} disabled={!onChange} onPress={() => onChange?.(n)} hitSlop={4}>
          <Text style={{ fontSize: size, color: n <= value ? theme.warn : theme.border }}>{n <= value ? '★' : '☆'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const BAR_CELLS = 20;

/** ASCII bar chart row:  label            right\n  ████████░░░░░░░░░░░░ */
export function Bar({ label, value, max, color, right }: { label: string; value: number; max: number; color: string; right: string }) {
  const filled = max > 0 ? Math.max(value > 0 ? 1 : 0, Math.round((value / max) * BAR_CELLS)) : 0;
  return (
    <View style={{ gap: 2 }}>
      {(label || right) && (
        <View style={s.rowBetween}>
          <Text style={{ flexShrink: 1 }}>{label}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>{right}</Text>
        </View>
      )}
      <Text style={{ fontSize: 13, letterSpacing: -0.5 }}>
        <Text style={{ color, fontSize: 13 }}>{'█'.repeat(filled)}</Text>
        <Text style={{ color: theme.border, fontSize: 13 }}>{'░'.repeat(BAR_CELLS - filled)}</Text>
      </Text>
    </View>
  );
}

export const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

export const s = StyleSheet.create({
  text: { fontFamily: theme.mono, color: theme.text, fontSize: 14, textTransform: 'lowercase' },
  screen: { flex: 1, backgroundColor: theme.bg },
  card: {
    backgroundColor: theme.card,
    borderRadius: theme.radius,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: theme.border,
  },
  h1: { fontFamily: theme.mono, fontSize: 20, fontWeight: '700', color: theme.primary },
  h2: { fontFamily: theme.mono, fontSize: 16, fontWeight: '700', color: theme.text },
  muted: { fontFamily: theme.mono, color: theme.muted, fontSize: 13 },
  label: { fontFamily: theme.mono, fontSize: 13, color: theme.accent },
  input: {
    fontFamily: theme.mono,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: theme.radius,
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'ios' ? 11 : 8,
    fontSize: 15,
    color: theme.text,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: theme.radius,
    borderWidth: 1,
  },
  btnSmall: { paddingHorizontal: 8, paddingVertical: 6 },
  btnText: { fontFamily: theme.mono, fontWeight: '700', fontSize: 14 },
  chipText: { fontFamily: theme.mono, color: theme.muted, fontSize: 14 },
  pill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: theme.radius, borderWidth: 1, alignSelf: 'flex-start', backgroundColor: theme.card },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  empty: { gap: 2, padding: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.border, borderRadius: theme.radius },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)' },
  sheet: { backgroundColor: theme.bg, borderTopWidth: 1, borderColor: theme.primary, padding: 14, maxHeight: '90%' },
  seg: { flexDirection: 'row', borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius },
  segItem: { flex: 1, paddingVertical: 8, alignItems: 'center' },
  segText: { fontFamily: theme.mono, color: theme.muted, fontSize: 13 },
});
