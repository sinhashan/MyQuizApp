import { contentApi } from '../../redux/api/contentApi';
import { isRecord } from '../../services/auth/identity';
import {
  parseNotificationClearResult,
  parseNotificationInbox,
  parseNotificationUnreadCount,
  type NotificationCursor,
  type NotificationInboxPage,
} from './model';

interface InboxQuery {
  userId: string;
  limit?: number;
  before?: NotificationCursor;
}

interface InboxUserQuery {
  userId: string;
}

function userIdFromState(state: unknown): string | undefined {
  return isRecord(state) && isRecord(state.auth) && isRecord(state.auth.user) &&
    typeof state.auth.user.id === 'string' ? state.auth.user.id : undefined;
}

function accountChanged() {
  return { error: { status: 'FETCH_ERROR' as const, message: 'The account changed. Please retry.' } };
}

export const notificationInboxApi = contentApi.injectEndpoints({
  endpoints: (builder) => ({
    getNotificationInbox: builder.query<NotificationInboxPage, InboxQuery>({
      async queryFn({ userId, limit = 30, before }, api, _extraOptions, runQuery) {
        if (userIdFromState(api.getState()) !== userId) return accountChanged();
        const response = await runQuery({
          url: '/notifications/inbox',
          params: {
            limit,
            ...(before ? { beforeAt: before.createdAt, beforeId: before.id } : {}),
          },
        });
        if (response.error) return { error: response.error };
        if (userIdFromState(api.getState()) !== userId) return accountChanged();
        try {
          return { data: parseNotificationInbox(response.data) };
        } catch (error) {
          return {
            error: {
              status: 'FETCH_ERROR',
              message: error instanceof Error ? error.message : 'Notification inbox response is invalid.',
            },
          };
        }
      },
      providesTags: (_result, _error, { userId }) => [{ type: 'NotificationInbox', id: userId }],
      keepUnusedDataFor: 30,
    }),
    getNotificationUnreadCount: builder.query<{ unreadCount: number }, InboxUserQuery>({
      async queryFn({ userId }, api, _extraOptions, runQuery) {
        if (userIdFromState(api.getState()) !== userId) return accountChanged();
        const response = await runQuery({ url: '/notifications/inbox/unread-count' });
        if (response.error) return { error: response.error };
        if (userIdFromState(api.getState()) !== userId) return accountChanged();
        try {
          return { data: parseNotificationUnreadCount(response.data) };
        } catch (error) {
          return {
            error: {
              status: 'FETCH_ERROR',
              message: error instanceof Error ? error.message : 'Notification unread count is invalid.',
            },
          };
        }
      },
      providesTags: (_result, _error, { userId }) => [{ type: 'NotificationInbox', id: userId }],
      keepUnusedDataFor: 30,
    }),
    markNotificationsSeen: builder.mutation<{ unreadCount: number }, InboxUserQuery>({
      async queryFn({ userId }, api, _extraOptions, runQuery) {
        if (userIdFromState(api.getState()) !== userId) return accountChanged();
        const response = await runQuery({ url: '/notifications/inbox/seen', method: 'POST', body: {} });
        if (response.error) return { error: response.error };
        if (userIdFromState(api.getState()) !== userId) return accountChanged();
        try {
          return { data: parseNotificationUnreadCount(response.data) };
        } catch (error) {
          return {
            error: {
              status: 'FETCH_ERROR',
              message: error instanceof Error ? error.message : 'Notification seen response is invalid.',
            },
          };
        }
      },
      invalidatesTags: (_result, _error, { userId }) => [{ type: 'NotificationInbox', id: userId }],
    }),
    clearNotificationInbox: builder.mutation<{ deletedCount: number }, InboxUserQuery>({
      async queryFn({ userId }, api, _extraOptions, runQuery) {
        if (userIdFromState(api.getState()) !== userId) return accountChanged();
        const response = await runQuery({ url: '/notifications/inbox', method: 'DELETE' });
        if (response.error) return { error: response.error };
        if (userIdFromState(api.getState()) !== userId) return accountChanged();
        try {
          return { data: parseNotificationClearResult(response.data) };
        } catch (error) {
          return {
            error: {
              status: 'FETCH_ERROR',
              message: error instanceof Error ? error.message : 'Notification clear response is invalid.',
            },
          };
        }
      },
      invalidatesTags: (_result, _error, { userId }) => [{ type: 'NotificationInbox', id: userId }],
    }),
  }),
});

export const {
  useGetNotificationInboxQuery,
  useLazyGetNotificationInboxQuery,
  useGetNotificationUnreadCountQuery,
  useMarkNotificationsSeenMutation,
  useClearNotificationInboxMutation,
} = notificationInboxApi;
