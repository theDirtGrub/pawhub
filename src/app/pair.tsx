// Opened by a pairing link: pawhub-beta://pair?url=<server>&code=<code>
// (the server's QR code leads to a page with this link). Hands both to
// settings, which shows them filled in, ready to pair.
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function PairLink() {
  const { url, code } = useLocalSearchParams<{ url?: string; code?: string }>();
  return <Redirect href={{ pathname: '/settings', params: { pairUrl: url ?? '', pairCode: code ?? '' } }} />;
}
