import { configureStore, createListenerMiddleware } from '@reduxjs/toolkit';

import { contentApi } from './api/contentApi';
import { clearMockSeriesMemory } from './api/mockSeriesApi';
import authSlice from './slices/authSlice';

const authListener = createListenerMiddleware();
authListener.startListening({
  actionCreator: authSlice.actions.clearUser,
  effect: (_action, api) => {
    clearMockSeriesMemory();
    api.dispatch(contentApi.util.resetApiState());
  },
});
authListener.startListening({
  actionCreator: authSlice.actions.setUser,
  effect: (action, api) => {
    const previous: unknown = api.getOriginalState();
    if (
      typeof previous === 'object' && previous !== null &&
      'auth' in previous && typeof previous.auth === 'object' && previous.auth !== null &&
      'user' in previous.auth
    ) {
      const user = previous.auth.user;
      if (
        typeof user !== 'object' || user === null ||
        !('id' in user) || user.id !== action.payload.id
      ) {
        clearMockSeriesMemory();
        api.dispatch(contentApi.util.resetApiState());
      }
    }
  },
});

export const store = configureStore({
  reducer: {
    [authSlice.reducerPath]: authSlice.reducer,
    [contentApi.reducerPath]: contentApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      immutableCheck: {
        ignoredPaths: [`${contentApi.reducerPath}.queries`, `${contentApi.reducerPath}.mutations`],
      },
      serializableCheck: {
        // API fulfillment payloads and cached quiz content can contain large JSON trees.
        ignoredActions: [
          `${contentApi.reducerPath}/executeQuery/fulfilled`,
          `${contentApi.reducerPath}/executeMutation/fulfilled`,
        ],
        ignoredPaths: [`${contentApi.reducerPath}.queries`, `${contentApi.reducerPath}.mutations`],
      },
    })
      .prepend(authListener.middleware)
      .concat(contentApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export type AppStore = typeof store;
