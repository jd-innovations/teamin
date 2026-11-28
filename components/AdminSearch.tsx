import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import { adminSearch, type AdminSearchResult } from '@/lib/admin';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { TextField } from './TextField';

const KIND_LABEL: Record<AdminSearchResult['kind'], string> = { person: 'People', group: 'Groups', listing: 'Listings', report: 'Reports' };
const KIND_ICON: Record<AdminSearchResult['kind'], 'person-outline' | 'people-outline' | 'pricetag-outline' | 'flag-outline'> = {
  person: 'person-outline',
  group: 'people-outline',
  listing: 'pricetag-outline',
  report: 'flag-outline',
};

/** Ctrl+K search across people, groups, listings and reports (admin_search, staff only). */
export function AdminSearch({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AdminSearchResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setQuery('');
      setResults([]);
      setError(null);
    }
  }, [visible]);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    let active = true;
    const t = setTimeout(() => {
      adminSearch(term)
        .then((r) => active && (setResults(r), setError(null)))
        .catch(() => active && setError('Search failed. Try again.'));
    }, 250);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [query]);

  function open(r: AdminSearchResult) {
    onClose();
    if (r.kind === 'person') router.push({ pathname: '/profile/[id]', params: { id: r.id } });
    else if (r.kind === 'group') router.push({ pathname: '/groups/[id]', params: { id: r.id } });
    else if (r.kind === 'listing') router.push({ pathname: '/listings/[id]', params: { id: r.id } });
    else router.push('/admin/reports');
  }

  const kinds = (['person', 'group', 'listing', 'report'] as const).filter((k) => results.some((r) => r.kind === k));

  return (
    // No animation: see Sheet.
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close search" onPress={onClose} style={{ flex: 1, backgroundColor: theme.color.overlay, alignItems: 'center', paddingTop: theme.space[11] }}>
        <Pressable
          onPress={() => undefined}
          style={{
            width: '92%',
            maxWidth: theme.layout.contentMaxWidth,
            maxHeight: '75%',
            backgroundColor: theme.color.surface.card,
            borderRadius: theme.radius.lg,
            padding: theme.space[4],
            gap: theme.space[3],
          }}
        >
          <TextField label="Search people, groups, listings, reports" value={query} onChangeText={setQuery} autoFocus autoCapitalize="none" autoCorrect={false} />
          {error ? <AppText variant="bodySmall">{error}</AppText> : null}
          <ScrollView keyboardShouldPersistTaps="handled">
            {query.trim().length >= 2 && results.length === 0 && !error ? <AppText color="tertiary">No results.</AppText> : null}
            {kinds.map((k) => (
              <View key={k} style={{ marginBottom: theme.space[3] }}>
                <AppText variant="label" color="secondary" style={{ marginBottom: theme.space[1] }}>
                  {KIND_LABEL[k].toUpperCase()}
                </AppText>
                {results
                  .filter((r) => r.kind === k)
                  .map((r) => (
                    <Pressable
                      key={`${r.kind}-${r.id}`}
                      accessibilityRole="button"
                      onPress={() => open(r)}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: theme.space[3],
                        paddingVertical: theme.space[2],
                        paddingHorizontal: theme.space[2],
                        borderRadius: theme.radius.md,
                        backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
                      })}
                    >
                      <Ionicons name={KIND_ICON[r.kind]} size={theme.space[5]} color={theme.color.icon.secondary} />
                      <View style={{ flex: 1 }}>
                        <AppText numberOfLines={1}>{r.title}</AppText>
                        {r.subtitle ? (
                          <AppText variant="caption" color="secondary" numberOfLines={1}>
                            {r.subtitle}
                          </AppText>
                        ) : null}
                      </View>
                    </Pressable>
                  ))}
              </View>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
