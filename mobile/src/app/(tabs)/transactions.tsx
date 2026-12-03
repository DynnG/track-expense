import { useEffect, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { Select } from '../../Select';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { api } from '../../api';
import { useSession } from '../../session';
import { BalanceSummary } from '../../BalanceSummary';
import { useSummary } from '../../data';
import { MonthPicker, useMonth } from '../../month';
import type { Category, Transaction } from '../../data';
import { Busy, Button, Empty, Failure, Field, ui } from '../../ui';
import { TransactionRow } from '../../widgets';
type Page = { items: Transaction[]; page: number; total: number };
export default function History() {
  const { user } = useSession(); const { month } = useMonth(); const focused = useIsFocused();
  const summary = useSummary(month, false);
  const [input, setInput] = useState(''); const [search, setSearch] = useState(''); const [category, setCategory] = useState(''); const [kind, setKind] = useState('');
  useEffect(() => { const timer = setTimeout(() => setSearch(input), 300); return () => clearTimeout(timer); }, [input]);
  const categories = useQuery({ queryKey: ['categories', user?.id], queryFn: ({ signal }) => api<Category[]>('/categories', { signal }), enabled: focused && !!user });
  const query = useInfiniteQuery({ queryKey: ['transactions', user?.id, month, category, kind, search], initialPageParam: 1, queryFn: ({ signal, pageParam }) => api<Page>(`/transactions?${new URLSearchParams({ month, category_id: category, type: kind, search, page: String(pageParam), page_size: '20' })}`, { signal }), getNextPageParam: last => last.page * 20 < last.total ? last.page + 1 : undefined, enabled: focused && !!user });
  const items = useMemo(() => query.data?.pages.flatMap(page => page.items) ?? [], [query.data]);
  const names = useMemo(() => new Map(categories.data?.map(c => [c.id, c.name]) ?? []), [categories.data]);
  return <SafeAreaView edges={['top']} style={ui.page}><FlatList data={items} keyExtractor={item => item.id} renderItem={({ item }) => <TransactionRow item={item} category={names.get(item.category_id) ?? 'Transaction'} />} contentContainerStyle={[ui.content, { gap: 0 }]} ItemSeparatorComponent={() => <View style={{ height: 10 }} />} keyboardShouldPersistTaps="handled" refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); void categories.refetch(); void summary.report.refetch(); }} initialNumToRender={12} maxToRenderPerBatch={12} windowSize={7} ListHeaderComponent={<View style={{ gap: 16, paddingBottom: 16 }}><Text style={ui.title}>Every peso, accounted for.</Text><MonthPicker />{summary.report.data && <BalanceSummary report={summary.report.data} />}{summary.report.error && <Failure message={summary.report.error.message} retry={() => void summary.report.refetch()} />}<Field label="Search descriptions" placeholder="Search transaction descriptions…" autoCapitalize="none" returnKeyType="search" value={input} onChangeText={setInput} maxLength={100} /><Select label="Category" value={category} onChange={setCategory} disabled={!categories.data} options={[{ label: "All categories", value: "" }, ...(categories.data?.map(c => ({ label: c.name, value: c.id })) ?? [])]} /><Select label="Transaction type" value={kind} onChange={setKind} options={[{ label: "All types", value: "" }, { label: "Expenses", value: "EXPENSE" }, { label: "Income", value: "INCOME" }]} />{input || category || kind ? <Button title="Clear filters" secondary onPress={() => { setInput(''); setSearch(''); setCategory(''); setKind(''); }} /> : null}<Text style={ui.label}>Newest first · {query.data?.pages[0]?.total ?? "…"} {query.data?.pages[0]?.total === 1 ? "transaction" : "transactions"}</Text>{query.error || categories.error ? <Failure message={(query.error || categories.error)!.message} retry={() => { void query.refetch(); void categories.refetch(); void summary.report.refetch(); }} /> : null}</View>} ListEmptyComponent={query.isPending ? <Busy /> : query.error ? undefined : <Empty title="No matching transactions" text="Change the month or filters, or tap + to add a transaction." />} ListFooterComponent={query.hasNextPage ? <Button title={query.isFetchingNextPage ? 'Loading…' : 'Load more'} disabled={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()} /> : undefined} /></SafeAreaView>;
}

