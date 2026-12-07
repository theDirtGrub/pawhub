// Drop-in replacement for React Native's Alert that keeps the app's
// all-lowercase style in native dialogs (titles, messages and button labels).
import { Alert as RNAlert, AlertButton, AlertOptions } from 'react-native';

const lc = (s?: string) => s?.toLowerCase();

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    RNAlert.alert(lc(title)!, lc(message), buttons?.map((b) => ({ ...b, text: lc(b.text) })), options);
  },
};
