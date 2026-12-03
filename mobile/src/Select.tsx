import { useState } from 'react';
import { FlatList, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors, ui } from './ui';

type Option = { label: string; value: string };
export function Select({ label, value, options, onChange, disabled = false }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const selected = options.find(option => option.value === value);
  return <View style={{ gap: 7 }}>
    <Text style={ui.label}>{label}</Text>
    <Pressable onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} accessibilityRole="button" accessibilityLabel={`${label}: ${selected?.label ?? 'Select a category'}`} accessibilityState={{ disabled, expanded: open }} disabled={disabled} onPress={() => setOpen(true)} style={({ pressed }) => [ui.input, ui.row, focused && { borderColor: colors.primary, borderWidth: 2, padding: 13 }, { opacity: disabled ? 0.6 : pressed ? 0.8 : 1 }]}>
      <Text style={{ color: colors.ink, flex: 1, fontSize: 16 }}>{selected?.label ?? 'Select a category'}</Text><Text style={{ color: colors.primary }} accessibilityElementsHidden>⌄</Text>
    </Pressable>
    <Modal visible={open && !disabled} transparent animationType="none" onRequestClose={() => setOpen(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(20,30,50,0.48)', justifyContent: 'center', padding: 20 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close selection" onPress={() => setOpen(false)} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        <View accessibilityViewIsModal style={[ui.card, { width: '100%', maxWidth: 560, maxHeight: '85%', alignSelf: 'center', padding: 16 }]}>
          <Text accessibilityRole="header" style={ui.heading}>{label}</Text>
          <FlatList data={options} keyExtractor={option => option.value} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} renderItem={({ item }) => <Pressable accessibilityRole="radio" accessibilityState={{ selected: item.value === value }} onPress={() => { onChange(item.value); setOpen(false); }} style={({ pressed }) => ({ minHeight: 48, padding: 12, borderRadius: 10, backgroundColor: item.value === value ? '#e3e9f7' : pressed ? colors.background : colors.card, flexDirection: 'row', gap: 12, alignItems: 'center' })}><Text style={{ color: colors.ink, flex: 1, fontSize: 16 }}>{item.label}</Text>{item.value === value && <Text style={{ color: colors.primary, fontWeight: '700' }}>✓</Text>}</Pressable>} />
          <Button title="Cancel" secondary onPress={() => setOpen(false)} />
        </View>
      </SafeAreaView>
    </Modal>
  </View>;
}
