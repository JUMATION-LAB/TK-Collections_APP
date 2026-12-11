import Ionicons from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getNotificationOwner, listNotifications, markAllNotificationsRead, setNotificationRead, softDeleteNotification, subscribeToShopperNotifications, undoDeleteNotification } from '@/components/home/notifications-service';
import type { ShopperNotification } from '@/components/home/notifications-service';

const localDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
function groupFor(value: string) {
  const now = new Date();
  const today = localDay(now);
  const date = new Date(value);
  const day = localDay(date);
  if (day === today) return 'Today';
  if (day === today - 86400000) return 'Yesterday';
  return 'Earlier';
}

function timeLabel(value: string) {
  const date = new Date(value);
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', ...(groupFor(value) === 'Earlier' ? { month: 'short', day: 'numeric' } : {}) }).format(date);
}

function iconFor(type: string) {
  if (type.includes('delivery')) return 'cube-outline' as const;
  if (type.includes('refund')) return 'card-outline' as const;
  if (type.includes('order') || type.includes('payment')) return 'bag-check-outline' as const;
  return 'person-circle-outline' as const;
}

export function NotificationsScreen({ onBack, onOpen, onUnreadCount }: {
  onBack: () => void;
  onOpen: (notification: ShopperNotification) => void | Promise<void>;
  onUnreadCount: (count: number) => void;
}) {
  const [rows, setRows] = useState<ShopperNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [menuRow, setMenuRow] = useState<ShopperNotification | null>(null);
  const [undoId, setUndoId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await listNotifications();
      setRows(next);
      onUnreadCount(next.filter((row) => !row.read_at).length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Notifications could not be loaded.');
    } finally { setLoading(false); }
  }, [onUnreadCount]);

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    return () => subscription.remove();
  }, [refresh]);
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let active = true;
    void getNotificationOwner().then((user) => {
      if (active) unsubscribe = subscribeToShopperNotifications(user.id, () => { void refresh(); });
    }).catch(() => undefined);
    return () => { active = false; unsubscribe?.(); };
  }, [refresh]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => subscription.remove();
  }, [onBack]);
  useEffect(() => {
    if (!undoId) return;
    const timer = setTimeout(() => setUndoId(null), 5000);
    return () => clearTimeout(timer);
  }, [undoId]);

  const grouped = useMemo(() => {
    const result: { title: string; rows: ShopperNotification[] }[] = [];
    for (const row of rows) {
      const title = groupFor(row.created_at);
      let group = result.find((item) => item.title === title);
      if (!group) { group = { title, rows: [] }; result.push(group); }
      group.rows.push(row);
    }
    return result;
  }, [rows]);

  const markAll = async () => {
    if (busy) return;
    setBusy(true);
    try { await markAllNotificationsRead(); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Notifications could not be updated.'); }
    finally { setBusy(false); }
  };

  const openRow = async (row: ShopperNotification) => {
    if (busy) return;
    setBusy(true);
    try {
      if (!row.read_at) await setNotificationRead(row.id, true);
      onUnreadCount(Math.max(0, rows.filter((item) => !item.read_at).length - (row.read_at ? 0 : 1)));
      await onOpen({ ...row, read_at: row.read_at ?? new Date().toISOString() });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'This notification could not be opened.'); }
    finally { setBusy(false); }
  };

  const markOne = async () => {
    if (!menuRow) return;
    const row = menuRow;
    setMenuRow(null);
    try { await setNotificationRead(row.id, true); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'This notification could not be updated.'); }
  };

  const deleteOne = async () => {
    if (!menuRow) return;
    const row = menuRow;
    setMenuRow(null);
    try { await softDeleteNotification(row.id); setUndoId(row.id); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'This notification could not be deleted.'); }
  };

  const undo = async () => {
    if (!undoId) return;
    try { await undoDeleteNotification(undoId); setUndoId(null); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Undo was not available.'); }
  };

  return <SafeAreaView style={styles.safe} edges={[]}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.back}><Ionicons name="arrow-back" size={23} color="#171717" /></Pressable>
      <Text style={styles.title}>Notifications</Text>
      <Pressable accessibilityRole="button" disabled={!rows.some((row) => !row.read_at) || busy} onPress={() => void markAll()} style={styles.markAll}><Text style={styles.markAllText}>Mark all as read</Text></Pressable>
    </View>
    {loading && !rows.length ? <ActivityIndicator color="#0067FF" style={styles.loader} /> : error && !rows.length ? <View style={styles.empty}><Text style={styles.emptyTitle}>Couldn’t load notifications</Text><Text style={styles.emptyCopy}>{error}</Text><Pressable onPress={() => void refresh()} style={styles.retry}><Text style={styles.retryText}>Retry</Text></Pressable></View> : rows.length === 0 ? <View style={styles.empty}><View style={styles.emptyIcon}><Ionicons name="notifications-outline" size={28} color="#0067FF" /></View><Text style={styles.emptyTitle}>You’re all caught up</Text><Text style={styles.emptyCopy}>Your sign-in and order updates will appear here.</Text></View> : <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
      {grouped.map((group) => <View key={group.title}>
        <Text style={styles.groupTitle}>{group.title}</Text>
        {group.rows.map((row) => <View key={row.id} style={[styles.row, !row.read_at && styles.unreadRow]}>
          <Pressable accessibilityRole="button" onPress={() => void openRow(row)} style={styles.rowMain}>
            <View style={styles.rowIcon}><Ionicons name={iconFor(row.event_type)} size={21} color="#0067FF" /></View>
            <View style={styles.copy}>
              <View style={styles.titleLine}><Text style={[styles.rowTitle, !row.read_at && styles.rowTitleUnread]}>{row.title}</Text>{!row.read_at && <View style={styles.unreadDot} />}</View>
              <Text style={styles.message}>{row.message}</Text>
              <Text style={styles.time}>{timeLabel(row.created_at)}</Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`More options for ${row.title}`} onPress={() => setMenuRow(row)} style={styles.more}><Text style={styles.moreText}>⋯</Text></Pressable>
        </View>)}
      </View>)}
    </ScrollView>}
    {undoId ? <View style={styles.undo}><Text style={styles.undoText}>Notification deleted</Text><Pressable accessibilityRole="button" onPress={() => void undo()}><Text style={styles.undoAction}>Undo</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Dismiss undo" onPress={() => setUndoId(null)}><Ionicons name="close" size={18} color="#FFFFFF" /></Pressable></View> : null}
    <Modal visible={!!menuRow} transparent animationType="fade" onRequestClose={() => setMenuRow(null)}>
      <Pressable style={styles.scrim} onPress={() => setMenuRow(null)}>
        <View style={styles.menu}>
          <Pressable accessibilityRole="button" onPress={() => void markOne()} style={styles.menuAction}><Ionicons name="checkmark-done-outline" size={20} color="#171717" /><Text style={styles.menuText}>Mark as read</Text></Pressable>
          <View style={styles.divider} />
          <Pressable accessibilityRole="button" onPress={() => void deleteOne()} style={styles.menuAction}><Ionicons name="trash-outline" size={20} color="#B42318" /><Text style={styles.deleteText}>Delete</Text></Pressable>
        </View>
      </Pressable>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { minHeight: 58, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EAE9E5', paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 38, height: 44, alignItems: 'flex-start', justifyContent: 'center' },
  title: { position: 'absolute', left: 58, right: 58, textAlign: 'center', fontFamily: 'Inter_700Bold', color: '#171717', fontSize: 22, lineHeight: 28 },
  markAll: { minWidth: 38, alignItems: 'flex-end', justifyContent: 'center', paddingVertical: 8 },
  markAllText: { fontFamily: 'Inter_600SemiBold', color: '#0067FF', fontSize: 13, lineHeight: 18 },
  loader: { marginTop: 54 },
  content: { paddingHorizontal: 18, paddingBottom: 35 },
  groupTitle: { marginTop: 20, marginBottom: 9, fontFamily: 'Inter_600SemiBold', color: '#6C6E72', fontSize: 14, lineHeight: 20 },
  row: { minHeight: 92, flexDirection: 'row', alignItems: 'flex-start', borderRadius: 15, marginBottom: 5, paddingVertical: 12, paddingHorizontal: 8 },
  unreadRow: { backgroundColor: '#F5F9FF' },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  rowIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EAF2FF', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  copy: { flex: 1, gap: 3 },
  titleLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  rowTitle: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 16, lineHeight: 22, color: '#171717' },
  rowTitleUnread: { fontFamily: 'Inter_600SemiBold' },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#0067FF', marginTop: 7 },
  message: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 21, color: '#44464B' },
  time: { marginTop: 3, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: '#85878B' },
  more: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: 'Inter_700Bold', fontSize: 22, lineHeight: 24, color: '#686B6F' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 54, gap: 8 },
  emptyIcon: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#EEF4FF', alignItems: 'center', justifyContent: 'center', marginBottom: 7 },
  emptyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 24, color: '#171717', textAlign: 'center' },
  emptyCopy: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: '#686B6F', textAlign: 'center' },
  retry: { marginTop: 5, paddingHorizontal: 20, minHeight: 42, borderRadius: 22, backgroundColor: '#BDFF5F', alignItems: 'center', justifyContent: 'center' },
  retryText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#171717' },
  inlineError: { marginTop: 10, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#B42318' },
  undo: { position: 'absolute', left: 15, right: 15, bottom: 18, minHeight: 52, paddingHorizontal: 15, borderRadius: 14, backgroundColor: '#26272A', flexDirection: 'row', alignItems: 'center', gap: 14, elevation: 5 },
  undoText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, color: '#FFFFFF' },
  undoAction: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#BDFF5F' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.28)', justifyContent: 'flex-end', padding: 16 },
  menu: { backgroundColor: '#FFFFFF', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 5, marginBottom: 12 },
  menuAction: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuText: { fontFamily: 'Inter_500Medium', fontSize: 16, color: '#171717' },
  deleteText: { fontFamily: 'Inter_500Medium', fontSize: 16, color: '#B42318' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E7E7E4' },
});
