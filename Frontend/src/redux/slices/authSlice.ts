import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { AuthState, User } from '../../types/auth.types';

const initialState: AuthState = {
  user: null,
  isAuthenticated: false,
  isLoading: true, // true until the app checks the persisted session
  initializationError: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    // Called on app start to restore a persisted session.
    setAuthLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload;
      if (action.payload) state.initializationError = null;
    },
    // Called when a session is found (login or app restart).
    setUser: (state, action: PayloadAction<User>) => {
      state.user = action.payload;
      state.isAuthenticated = true;
      state.initializationError = null;
    },
    setInitializationError: (state, action: PayloadAction<string>) => {
      state.initializationError = action.payload;
      state.isLoading = false;
    },
    // Called when the user is signed out.
    clearUser: (state) => {
      state.user = null;
      state.isAuthenticated = false;
      state.isLoading = false;
      state.initializationError = null;
    },
  },
});

export const { setAuthLoading, setUser, clearUser } = authSlice.actions;
export default authSlice;
