import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { downloadCsv, toCsv } from '@/lib/csv';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { TextField } from './TextField';

export interface DataColumn<T> {
  key: string;
  label: string;
  /** Text shown in the cell, used for filtering and the CSV export. */
  value: (row: T) => string;
  /** Sort key when it differs from the shown text (dates, numbers). */
  sortValue?: (row: T) => string | number;
  /** Relative width (flex). Defaults to 1. */
  flex?: number;
}

export interface DataTableProps<T> {
  rows: T[];
  columns: DataColumn<T>[];
  rowKey: (row: T) => string;
  onRowPress?: (row: T) => void;
  /** File name for Export CSV; omit to hide the button. */
  csvName?: string;
  searchPlaceholder?: string;
  pageSize?: number;
  emptyText?: string;
}

/**
 * Admin data table (docs/admin-dashboard-plan.md): filter across every column, sort by any column,
 * pages, CSV export of the filtered rows. Desktop-first; on narrow screens rows wrap.
 */
export function DataTable<T>({ rows, columns, rowKey, onRowPress, csvName, searchPlaceholder = 'Filter', pageSize = 50, emptyText = 'Nothing here yet.' }: DataTableProps<T>) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = q ? rows.filter((r) => columns.some((c) => c.value(r).toLowerCase().includes(q))) : rows;
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col) {
        const key = col.sortValue ?? col.value;
        out = [...out].sort((a, b) => {
          const x = key(a);
          const y = key(b);
          return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
        });
      }
    }
    return out;
  }, [rows, columns, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * pageSize, current * pageSize + pageSize);

  function toggleSort(key: string) {
    haptics.selection();
    setSort((s) => (s?.key === key ? (s.dir === 1 ? { key, dir: -1 } : null) : { key, dir: 1 }));
  }

  function exportCsv() {
    if (!csvName) return;
    downloadCsv(`${csvName}.csv`, toCsv(columns.map((c) => c.label), filtered.map((r) => columns.map((c) => c.value(r)))));
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: theme.space[3], flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: theme.space[11] * 3 }}>
          <TextField
            label={searchPlaceholder}
            value={query}
            onChangeText={(t) => {
              setQuery(t);
              setPage(0);
            }}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        {csvName ? <Button label="Export CSV" variant="secondary" size="sm" icon="download-outline" onPress={exportCsv} disabled={filtered.length === 0} /> : null}
      </View>

      <Card padded={false}>
        <View
          accessibilityRole="header"
          style={{
            flexDirection: 'row',
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[3],
            borderBottomWidth: theme.borderWidth.thin,
            borderBottomColor: theme.color.border.subtle,
            gap: theme.space[3],
          }}
        >
          {columns.map((c) => (
            <Pressable
              key={c.key}
              accessibilityRole="button"
              accessibilityLabel={`Sort by ${c.label}`}
              onPress={() => toggleSort(c.key)}
              style={{ flex: c.flex ?? 1, flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}
            >
              <AppText variant="label" color="secondary" numberOfLines={1}>
                {c.label.toUpperCase()}
              </AppText>
              {sort?.key === c.key ? (
                <Ionicons name={sort.dir === 1 ? 'arrow-up' : 'arrow-down'} size={theme.space[4]} color={theme.color.icon.secondary} />
              ) : null}
            </Pressable>
          ))}
        </View>

        {visible.length === 0 ? (
          <AppText color="secondary" style={{ padding: theme.space[5] }}>
            {query ? 'No matches.' : emptyText}
          </AppText>
        ) : (
          visible.map((row, i) => (
            <Pressable
              key={rowKey(row)}
              disabled={!onRowPress}
              onPress={() => onRowPress?.(row)}
              accessibilityRole={onRowPress ? 'button' : undefined}
              style={({ pressed }) => ({
                flexDirection: 'row',
                paddingHorizontal: theme.space[4],
                paddingVertical: theme.space[3],
                gap: theme.space[3],
                borderBottomWidth: i < visible.length - 1 ? theme.borderWidth.thin : 0,
                borderBottomColor: theme.color.border.subtle,
                backgroundColor: pressed ? theme.color.action.ghost.backgroundPressed : theme.color.action.ghost.background,
              })}
            >
              {columns.map((c) => (
                <AppText key={c.key} variant="bodySmall" style={{ flex: c.flex ?? 1 }} numberOfLines={2}>
                  {c.value(row)}
                </AppText>
              ))}
            </Pressable>
          ))
        )}
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="caption" color="tertiary">
          {filtered.length === rows.length ? `${rows.length} rows` : `${filtered.length} of ${rows.length} rows`}
        </AppText>
        {pages > 1 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
            <Button label="Previous" variant="ghost" size="sm" onPress={() => setPage(current - 1)} disabled={current === 0} />
            <AppText variant="caption" color="secondary">{`Page ${current + 1} of ${pages}`}</AppText>
            <Button label="Next" variant="ghost" size="sm" onPress={() => setPage(current + 1)} disabled={current >= pages - 1} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
