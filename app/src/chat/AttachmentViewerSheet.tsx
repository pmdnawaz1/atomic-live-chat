import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sheet } from '../ui/Sheet';
import { IconButton } from '../ui/Icon';
import { useTheme } from '../theme';
import { renderPdfPages } from 'expo-pdf-render';

export type AttachmentViewerData =
  { kind: 'image'; title: string; uri: string } | { kind: 'pdf'; title: string; fileUri: string };

/** Viewing renders up to this many pages; OCR stays capped separately. */
const MAX_VIEW_PAGES = 15;

function PdfPager({ fileUri }: { fileUri: string }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [pages, setPages] = useState<string[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void renderPdfPages(fileUri, MAX_VIEW_PAGES, 1.5).then(
      (res) => {
        if (cancelled) return;
        setPages(res.pages);
        setTotal(res.totalPages);
      },
      (e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [fileUri]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={[styles.note, { color: theme.danger }]}>{error}</Text>
      </View>
    );
  }
  if (!pages) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.textMuted} />
      </View>
    );
  }
  return (
    <View style={styles.pagerWrap}>
      <FlatList
        horizontal
        pagingEnabled
        data={pages}
        keyExtractor={(uri) => uri}
        showsHorizontalScrollIndicator={false}
        renderItem={({ item }) => (
          <Image
            source={{ uri: item }}
            style={{ width: width - 32, flex: 1 }}
            resizeMode="contain"
            accessible
            accessibilityLabel="PDF page"
          />
        )}
      />
      <Text style={[styles.note, { color: theme.textMuted }]}>
        {total > pages.length
          ? `First ${pages.length} of ${total} pages`
          : `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`}
      </Text>
    </View>
  );
}

/**
 * Full-screen viewer for an attached file: the photo itself, or the PDF's
 * pages. This is the file as picked — the extracted text the model saw
 * opens from Sources instead.
 */
export default function AttachmentViewerSheet({
  visible,
  onClose,
  data,
}: {
  visible: boolean;
  onClose: () => void;
  data: AttachmentViewerData | null;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (!visible || !data) return null;
  return (
    <Sheet visible onClose={onClose} fullScreen scroll={false}>
      <View style={[styles.header, { paddingTop: insets.top + 8, borderColor: theme.border }]}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {data.title}
        </Text>
        <IconButton name="close" size={24} label="Close viewer" onPress={onClose} />
      </View>
      <View style={styles.body}>
        {data.kind === 'image' ? (
          <Image
            source={{ uri: data.uri }}
            style={styles.image}
            resizeMode="contain"
            accessible
            accessibilityLabel={data.title}
          />
        ) : (
          <PdfPager fileUri={data.fileUri} />
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '600', flex: 1 },
  body: { flex: 1, padding: 16 },
  image: { flex: 1, borderRadius: 12 },
  pagerWrap: { flex: 1, gap: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 12, textAlign: 'center' },
});
