import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { FlatList, Modal, NativeScrollEvent, NativeSyntheticEvent, Pressable, useWindowDimensions, View } from 'react-native';
import { Alert } from '../../../lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePetId } from '../../../components/pet';
import { Button, Empty, IconButton, Input, Muted, s, Segmented, Text } from '../../../components/ui';
import { FileImage } from '../../../components/FileImage';
import { useKeyboardOverlap, ViewRef } from '../../../components/keyboard';
import { discardFile, openFile, pickPhotos, takePhoto } from '../../../lib/files';
import { fmtDate, nowIso, uid } from '../../../lib/util';
import { usePetData, useStore } from '../../../store/store';
import { Photo } from '../../../store/types';

export default function Photos() {
  const id = usePetId();
  const { pet, photos } = usePetData(id);
  const { upsert, remove } = useStore();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<'all' | 'fav'>('all');
  // The viewer swipes through the photos that were on screen when it opened.
  // `deck` keeps their ids, so un-favouriting one in the favourites filter
  // doesn't pull it out from under you.
  const [deck, setDeck] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [caption, setCaption] = useState('');
  const [pageH, setPageH] = useState(0);
  const viewerRef = useRef<ViewRef>(null);
  const kb = useKeyboardOverlap(viewerRef); // caption box rises above the keyboard
  const viewing = deck.length ? (photos.find((p) => p.id === deck[index]) ?? null) : null;

  const saveCaption = () => {
    if (viewing && caption.trim() !== (viewing.caption ?? '')) upsert('photos', { ...viewing, caption: caption.trim() || undefined });
  };

  const onSwipe = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next === index || next < 0 || next >= deck.length) return;
    saveCaption();
    setIndex(next);
    setCaption(photos.find((p) => p.id === deck[next])?.caption ?? '');
  };

  if (!pet) return null;

  const shown = filter === 'fav' ? photos.filter((p) => p.favorite) : photos;
  const size = (width - 16 * 2 - 4 * 2) / 3;

  const add = async (source: 'camera' | 'gallery') => {
    const ids = source === 'camera' ? [await takePhoto(pet.id)].filter((u): u is string => !!u) : await pickPhotos(pet.id);
    ids.forEach((fileId) => upsert('photos', { id: uid(), petId: pet.id, fileId, takenAt: nowIso() }));
  };

  const open = (p: Photo) => {
    setDeck(shown.map((x) => x.id));
    setIndex(shown.findIndex((x) => x.id === p.id));
    setCaption(p.caption ?? '');
  };
  const close = () => {
    saveCaption();
    setDeck([]);
  };

  const del = (p: Photo) =>
    Alert.alert('Delete photo?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          remove('photos', p.id);
          discardFile(p.fileId);
          const rest = deck.filter((x) => x !== p.id);
          if (rest.length === 0) return setDeck([]);
          const next = Math.min(index, rest.length - 1);
          setDeck(rest);
          setIndex(next);
          setCaption(photos.find((x) => x.id === rest[next])?.caption ?? '');
        },
      },
    ]);

  return (
    <View style={[s.screen, { padding: 16, gap: 12 }]}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Camera" icon="camera" color={pet.color} onPress={() => add('camera')} style={{ flex: 1 }} />
        <Button title="Gallery" icon="images" variant="secondary" color={pet.color} onPress={() => add('gallery')} style={{ flex: 1 }} />
      </View>
      {photos.length > 0 && (
        <Segmented
          color={pet.color}
          value={filter}
          onChange={setFilter}
          options={[
            { key: 'all', label: `All (${photos.length})` },
            { key: 'fav', label: `Favourites (${photos.filter((p) => p.favorite).length})` },
          ]}
        />
      )}
      <FlatList
        data={shown}
        keyExtractor={(p) => p.id}
        numColumns={3}
        columnWrapperStyle={{ gap: 4 }}
        contentContainerStyle={{ gap: 4, paddingBottom: 24 }}
        ListEmptyComponent={
          <Empty icon="images-outline" title={filter === 'fav' ? 'No favourites yet' : 'No photos yet'} body={`Snap or import photos of ${pet.name}.`} />
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => open(item)}>
            <FileImage fileId={item.fileId} style={{ width: size, height: size, borderRadius: 2 }} />
            {item.favorite && <Ionicons name="heart" size={16} color="#fff" style={{ position: 'absolute', right: 6, top: 6 }} />}
          </Pressable>
        )}
      />

      <Modal visible={!!viewing} onRequestClose={close} animationType="fade">
        {viewing && (
          <View ref={viewerRef} collapsable={false} style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top, paddingBottom: kb.overlap > 0 ? kb.overlap + 8 : insets.bottom + 8 }}>
            <View style={[s.rowBetween, { padding: 12 }]}>
              <View style={s.row}>
                <IconButton icon="close" color="#fff" onPress={close} />
                {deck.length > 1 && <Text style={{ color: '#fff', fontSize: 13 }}>{`${index + 1} / ${deck.length}`}</Text>}
              </View>
              <View style={s.row}>
                <IconButton
                  icon={viewing.favorite ? 'heart' : 'heart-outline'}
                  color={viewing.favorite ? '#FF5A7A' : '#fff'}
                  onPress={() => upsert('photos', { ...viewing, favorite: !viewing.favorite })}
                />
                <IconButton
                  icon="share-outline"
                  color="#fff"
                  onPress={async () => {
                    await openFile(viewing.fileId, `${pet.name}-${viewing.takenAt.slice(0, 10)}.jpg`, 'image/jpeg');
                  }}
                />
                <IconButton icon="trash-outline" color="#fff" onPress={() => del(viewing)} />
              </View>
            </View>
            <View style={{ flex: 1 }} onLayout={(e) => setPageH(e.nativeEvent.layout.height)}>
              {pageH > 0 && (
                <FlatList
                  data={deck}
                  keyExtractor={(x) => x}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  initialScrollIndex={index}
                  getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
                  onScroll={onSwipe}
                  scrollEventThrottle={32}
                  windowSize={3}
                  initialNumToRender={1}
                  maxToRenderPerBatch={2}
                  renderItem={({ item }) => {
                    const p = photos.find((x) => x.id === item);
                    return p ? (
                      <FileImage fileId={p.fileId} variant="full" style={{ width, height: pageH }} contentFit="contain" />
                    ) : (
                      <View style={{ width, height: pageH }} />
                    );
                  }}
                />
              )}
            </View>
            <View style={{ padding: 12, gap: 6 }}>
              <Muted>{`// ${fmtDate(viewing.takenAt)}`}</Muted>
              <Input value={caption} onChangeText={setCaption} placeholder="caption: …" />
            </View>
          </View>
        )}
      </Modal>
    </View>
  );
}

