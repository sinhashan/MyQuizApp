import NetInfo from '@react-native-community/netinfo';
import { setupListeners } from '@reduxjs/toolkit/query';
import { AppState } from 'react-native';

import type { AppDispatch } from './store';

export function setupContentListeners(dispatch: AppDispatch): () => void {
  return setupListeners(dispatch, (listenerDispatch, { onFocus, onFocusLost, onOnline, onOffline }) => {
    const appSubscription = AppState.addEventListener('change', (state) => {
      listenerDispatch(state === 'active' ? onFocus() : onFocusLost());
    });
    let wasOnline = true;
    const unsubscribeNetwork = NetInfo.addEventListener((state) => {
      if (state.isConnected === null) return;
      const online = state.isConnected && state.isInternetReachable !== false;
      if (online === wasOnline) return;
      wasOnline = online;
      listenerDispatch(online ? onOnline() : onOffline());
    });
    listenerDispatch(AppState.currentState === 'active' ? onFocus() : onFocusLost());

    return () => {
      appSubscription.remove();
      unsubscribeNetwork();
    };
  });
}