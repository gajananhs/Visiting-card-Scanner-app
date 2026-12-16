import { router } from 'expo-router';
import { ArrowUpDown, CalendarDays, MoreHorizontal, Plus, SearchX, SlidersHorizontal, Star, Users } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Chip,
  EmptyState,
  IconButton,
  ScreenHeader,
  SearchBar,
  Skeleton,
  Text,
  useTabBarInset,
} from '@/components/ui';
import { contactsRepo, eventsRepo, tagsRepo } from '@/db';
import { dialUrl, openExternal } from '@/features/contacts/actions';
import { ContactRow } from '@/features/contacts/components/ContactRow';
import { buildSections, type ContactSection } from '@/features/contacts/sections';
import { LeadFilterSheet } from '@/features/leads/components/LeadFilterSheet';
import { EMPTY_LEAD_FILTERS, activeFilterCount, leadFiltersToQuery, type LeadFilters } from '@/features/leads/filters';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { displayName, pluralize } from '@/lib/strings';
import { actionSheet, confirm } from '@/stores/dialogStore';
import { useSettingsStore, type ContactSortMode } from '@/stores/settingsStore';
import { toast } from '@/stores/toastStore';
import { useTheme } from '@/theme';
import type { ContactListItem } from '@/types/models';

type Filter =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'recent' }
  | { kind: 'tag'; id: string }
  | { kind: 'event'; id: string };

const SORT_LABELS: Record<ContactSortMode, string> = { name: 'Name', recent: 'Recently added', company: 'Company' };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function ContactsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tabInset = useTabBarInset();
  const sort = useSettingsStore((s) => s.contactSort);
  const setSetting = useSettingsStore((s) => s.set);

  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim(), 150);
  const [selectedFilter, setFilter] = useState<Filter>({ kind: 'all' });
  const [leadFilters, setLeadFilters] = useState<LeadFilters>(EMPTY_LEAD_FILTERS);
  const [filterSheet, setFilterSheet] = useState(false);
  const leadFilterCount = activeFilterCount(leadFilters);
  const leadKey = JSON.stringify(leadFilters);
  const { data: tags = [], loading: tagsLoading } = useLiveQuery(() => tagsRepo.listTags(), [], ['tags', 'contact_tags']);
  const { data: events = [], loading: eventsLoading } = useLiveQuery(
    () => eventsRepo.listEvents(),
    [],
    ['networking_events', 'event_contacts'],
  );
  // A tag / event filter falls back to "All" once its tag or event is deleted.
  const filter: Filter =
    (selectedFilter.kind === 'tag' && !tagsLoading && !tags.some((t) => t.id === selectedFilter.id)) ||
    (selectedFilter.kind === 'event' && !eventsLoading && !events.some((e) => e.id === selectedFilter.id))
      ? { kind: 'all' }
      : selectedFilter;
  const filterKey = filter.kind === 'tag' || filter.kind === 'event' ? `${filter.kind}:${filter.id}` : filter.kind;

  const { data: contacts, loading } = useLiveQuery(
    () => {
      const lead = leadFiltersToQuery(leadFilters);
      const recent = filter.kind === 'recent' ? new Date(Date.now() - 7 * 86_400_000).toISOString() : undefined;
      // Both "This week" and a captured range can apply: the narrower (later) start wins.
      const createdAfter = [recent, lead.createdAfter].filter(Boolean).sort().pop();
      return contactsRepo.listContacts({
        search,
        sort,
        favoritesOnly: filter.kind === 'favorites',
        tagId: filter.kind === 'tag' ? filter.id : null,
        eventId: filter.kind === 'event' ? filter.id : null,
        ...lead,
        createdAfter,
      });
    },
    [search, sort, filterKey, leadKey],
    ['contacts', 'contact_tags', 'tags', 'contact_card_images', 'event_contacts', 'contact_follow_ups'],
  );
  const { data: total = 0 } = useLiveQuery(() => contactsRepo.countContacts(), [], ['contacts']);
  const sections = useMemo(() => buildSections(contacts ?? [], sort), [contacts, sort]);
  const listRef = useRef<SectionList<ContactListItem, ContactSection>>(null);

  const chooseSort = async () => {
    const value = (await actionSheet({
      title: 'Sort contacts',
      options: (Object.keys(SORT_LABELS) as ContactSortMode[]).map((k) => ({
        label: SORT_LABELS[k],
        value: k,
        description: k === sort ? 'Current' : undefined,
      })),
    })) as ContactSortMode | null;
    if (value) setSetting('contactSort', value);
  };

  const chooseEvent = async () => {
    const id = await actionSheet({
      title: 'Show contacts from',
      options: events.map((e) => ({ label: e.name, value: e.id, description: pluralize(e.contactCount, 'contact') })),
    });
    if (id) setFilter({ kind: 'event', id });
  };

  const openOverflow = async () => {
    const choice = await actionSheet({
      options: [
        { label: 'Add contact manually', value: 'new' },
        { label: 'Manage tags', value: 'tags' },
        { label: 'Import & export', value: 'data', description: 'CSV, vCard and phone contacts' },
      ],
    });
    if (choice === 'new') router.push('/contact/new');
    if (choice === 'tags') router.push('/tags');
    if (choice === 'data') router.push('/data');
  };

  const openContact = useCallback((c: ContactListItem) => {
    router.push({ pathname: '/contact/[id]', params: { id: c.id } });
  }, []);

  const contactMenu = useCallback(async (c: ContactListItem) => {
    const phone = c.phones[0];
    const choice = await actionSheet({
      title: displayName(c),
      options: [
        { label: c.isFavorite ? 'Remove from favourites' : 'Add to favourites', value: 'fav' },
        ...(phone ? [{ label: `Call ${phone.value}`, value: 'call' }] : []),
        { label: 'Edit', value: 'edit' },
        { label: 'Delete', value: 'delete', destructive: true },
      ],
    });
    if (choice === 'fav') await contactsRepo.setFavorite(c.id, !c.isFavorite);
    if (choice === 'call' && phone) await openExternal(dialUrl(phone));
    if (choice === 'edit') router.push({ pathname: '/contact/[id]/edit', params: { id: c.id } });
    if (choice === 'delete') {
      const ok = await confirm({
        title: `Delete ${displayName(c)}?`,
        message: 'Their notes, card images and follow-ups are deleted too.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (ok) {
        await contactsRepo.deleteContact(c.id);
        toast.show('Contact deleted');
      }
    }
  }, []);

  const showIndex = sort === 'name' && !search && sections.length > 4 && (contacts?.length ?? 0) > 20;
  const emptyLibrary = !loading && total === 0;
  const activeEvent = filter.kind === 'event' ? events.find((e) => e.id === filter.id) : undefined;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background, paddingTop: insets.top }]}>
      <ScreenHeader
        variant="large"
        title="Contacts"
        subtitle={total ? pluralize(total, 'person', 'people') : undefined}
        right={
          <>
            <IconButton icon={Plus} accessibilityLabel="Add contact" variant="filled" onPress={() => router.push('/contact/new')} />
            <IconButton icon={MoreHorizontal} accessibilityLabel="More options" variant="filled" onPress={openOverflow} />
          </>
        }
      />

      {emptyLibrary ? (
        <View style={[styles.flex, { paddingBottom: tabInset }]}>
          <EmptyState
            icon={Users}
            title="Your network starts here"
            message="Scan a business card and Event Card Scanner reads it on your phone — no internet needed. Or add someone by hand."
            actionLabel="Scan a card"
            onAction={() => router.push('/scan/camera')}
            secondaryLabel="Add manually"
            onSecondary={() => router.push('/contact/new')}
            style={styles.emptyCenter}
          />
        </View>
      ) : (
        <>
          <View style={{ paddingHorizontal: theme.spacing.xl, gap: theme.spacing.md }}>
            <SearchBar value={query} onChangeText={setQuery} placeholder="Search name, company, phone, tag" />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.chips, { paddingHorizontal: theme.spacing.xl }]}
            style={styles.chipScroller}
            keyboardShouldPersistTaps="handled"
          >
            <Chip
              label={leadFilterCount ? `Filters · ${leadFilterCount}` : 'Filters'}
              icon={SlidersHorizontal}
              selected={leadFilterCount > 0}
              onPress={() => setFilterSheet(true)}
            />
            <Chip label="All" selected={filter.kind === 'all'} onPress={() => setFilter({ kind: 'all' })} />
            <Chip
              label="Favourites"
              icon={Star}
              selected={filter.kind === 'favorites'}
              onPress={() => setFilter({ kind: 'favorites' })}
            />
            <Chip label="This week" selected={filter.kind === 'recent'} onPress={() => setFilter({ kind: 'recent' })} />
            {events.length ? (
              <Chip
                label={activeEvent ? activeEvent.name : 'Events'}
                icon={CalendarDays}
                selected={filter.kind === 'event'}
                onPress={chooseEvent}
              />
            ) : null}
            {tags.map((t) => (
              <Chip
                key={t.id}
                label={t.name}
                dotColor={filter.kind === 'tag' && filter.id === t.id ? undefined : t.color}
                selected={filter.kind === 'tag' && filter.id === t.id}
                onPress={() =>
                  setFilter(filter.kind === 'tag' && filter.id === t.id ? { kind: 'all' } : { kind: 'tag', id: t.id })
                }
              />
            ))}
          </ScrollView>

          <View style={[styles.sortRow, { paddingHorizontal: theme.spacing.xl }]}>
            <Text variant="footnote" color="textTertiary">
              {contacts ? pluralize(contacts.length, 'result') : ' '}
            </Text>
            <Pressable
              onPress={chooseSort}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`Sorted by ${SORT_LABELS[sort]}. Change sort`}
              style={styles.sortButton}
            >
              <ArrowUpDown size={14} color={theme.colors.textSecondary} />
              <Text variant="footnote" weight="medium" color="textSecondary">
                {SORT_LABELS[sort]}
              </Text>
            </Pressable>
          </View>

          <View style={styles.flex}>
            {loading && !contacts ? (
              <View style={{ padding: theme.spacing.xl, gap: 18 }}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <View key={i} style={styles.skeletonRow}>
                    <Skeleton width={46} height={46} radius={23} />
                    <View style={styles.flexGap}>
                      <Skeleton width="55%" height={14} />
                      <Skeleton width="35%" height={12} />
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <SectionList
                ref={listRef}
                sections={sections}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => <ContactRow contact={item} onPress={openContact} onLongPress={contactMenu} />}
                renderSectionHeader={({ section }) => (
                  <View style={[styles.sectionHeader, { backgroundColor: theme.colors.background }]}>
                    <Text variant="overline" color="textTertiary">
                      {section.title}
                    </Text>
                  </View>
                )}
                stickySectionHeadersEnabled
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                initialNumToRender={20}
                windowSize={11}
                contentContainerStyle={{ paddingBottom: tabInset, paddingRight: showIndex ? 18 : 0 }}
                ListEmptyComponent={
                  <EmptyState
                    compact
                    icon={SearchX}
                    title="No matches"
                    message={search ? `Nothing found for “${search}”.` : 'No contacts match this filter yet.'}
                    actionLabel={search ? 'Scan a new card' : 'Show all'}
                    onAction={
                      search
                        ? () => router.push('/scan/camera')
                        : () => {
                            setFilter({ kind: 'all' });
                            setLeadFilters(EMPTY_LEAD_FILTERS);
                          }
                    }
                  />
                }
              />
            )}
            {showIndex ? (
              <AlphabetRail
                letters={sections.map((s) => s.title)}
                bottomInset={tabInset}
                onSelect={(i) =>
                  listRef.current?.scrollToLocation({ sectionIndex: i, itemIndex: 0, viewOffset: 0, animated: false })
                }
              />
            ) : null}
          </View>
        </>
      )}
      <LeadFilterSheet
        visible={filterSheet}
        onClose={() => setFilterSheet(false)}
        value={leadFilters}
        onApply={setLeadFilters}
      />
    </View>
  );
}

/** Thin A–Z index on the right edge; tap a letter to jump to its section. */
function AlphabetRail({
  letters,
  onSelect,
  bottomInset,
}: {
  letters: string[];
  onSelect: (index: number) => void;
  bottomInset: number;
}) {
  return (
    <View style={[styles.rail, { bottom: bottomInset }]} pointerEvents="box-none">
      {letters.map((l, i) => (
        <Pressable
          key={l}
          onPress={() => onSelect(i)}
          hitSlop={{ left: 12, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={`Jump to ${l}`}
          style={styles.railItem}
        >
          <Text variant="caption" weight="semibold" color="accent" style={styles.railText}>
            {l}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexGap: { flex: 1, gap: 8 },
  emptyCenter: { flex: 1, justifyContent: 'center' },
  chipScroller: { flexGrow: 0 },
  chips: { gap: 8, paddingVertical: 12 },
  sortRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 4 },
  sortButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  sectionHeader: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  rail: { position: 'absolute', right: 2, top: 0, justifyContent: 'center', alignItems: 'center', width: 18 },
  railItem: { paddingVertical: 1, alignItems: 'center', width: 18 },
  railText: { fontSize: 10, lineHeight: 13 },
});
