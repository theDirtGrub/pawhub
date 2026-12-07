import { Ionicons } from '@expo/vector-icons';
import { Image, ImageContentFit } from 'expo-image';
import { useState } from 'react';
import { ImageStyle, StyleProp, View } from 'react-native';
import { useFileSource } from '../lib/files';
import { theme } from './ui';

/**
 * Shows an image by fileId: the local copy if this phone has one, otherwise
 * the home server's thumbnail (or full image), cached on disk by expo-image.
 */
export function FileImage({
  fileId,
  style,
  variant = 'thumb',
  width = 400,
  contentFit = 'cover',
}: {
  fileId: string;
  style: StyleProp<ImageStyle>;
  variant?: 'thumb' | 'full';
  width?: number;
  contentFit?: ImageContentFit;
}) {
  const source = useFileSource(fileId, variant, width);
  const [failedUri, setFailedUri] = useState<string>();
  if (!source || failedUri === source.uri)
    return (
      <View style={[style as object, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center' }]}>
        <Ionicons name="cloud-offline-outline" size={20} color={theme.muted} />
      </View>
    );
  return (
    <Image
      source={source}
      style={style}
      contentFit={contentFit}
      cachePolicy="disk"
      recyclingKey={fileId}
      transition={150}
      onError={() => setFailedUri(source.uri)}
    />
  );
}
