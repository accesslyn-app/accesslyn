import { beforeEach, expect, jest, test } from '@jest/globals';
import type { PropsWithChildren } from 'react';
import type { Session } from '@supabase/supabase-js';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { loadProfile } from '@/services/profileService';
import type { Profile } from '@/types/auth';

let mockNotify: (event: string, value: Session | null) => void;
jest.mock('@/lib/supabase', () => ({
  configurationError: null,
  supabase: { auth: {
    getSession: jest.fn(),
    onAuthStateChange: jest.fn((callback: (event: string, value: Session | null) => void) => {
      mockNotify = callback;
      return { data: { subscription: { unsubscribe: jest.fn() } } };
    }),
    startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn(),
  } },
}));
jest.mock('@/services/profileService', () => ({ loadProfile: jest.fn() }));
const profile = (id: string, role: 'admin' | 'user'): Profile => ({ id, role, full_name: id, created_at: '', updated_at: '' });
const session = (id: string) => ({ user: { id }, access_token: id }) as Session;
const wrapper = ({children}: PropsWithChildren) => <AuthProvider>{children}</AuthProvider>;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(supabase!.auth.getSession).mockResolvedValue({ data: { session: session('admin') }, error: null });
});

test('logout immediately clears a loaded administrator profile', async () => {
  jest.mocked(loadProfile).mockResolvedValue(profile('admin','admin'));
  const { result } = await renderHook(useAuth, { wrapper });
  await waitFor(() => expect(result.current.profile?.role).toBe('admin'));
  await act(() => mockNotify('SIGNED_OUT', null));
  expect(result.current.session).toBeNull();
  expect(result.current.profile).toBeNull();
  expect(result.current.loading).toBe(false);
});

test('a stale administrator lookup cannot overwrite the next signed-in user', async () => {
  let finishAdmin!: (value: Profile) => void;
  const adminLookup = new Promise<Profile>(resolve => { finishAdmin = resolve; });
  jest.mocked(loadProfile).mockImplementation(id => id === 'admin' ? adminLookup : Promise.resolve(profile('member','user')));
  const { result } = await renderHook(useAuth, { wrapper });
  await waitFor(() => expect(loadProfile).toHaveBeenCalledWith('admin'));
  await act(() => mockNotify('SIGNED_IN', session('member')));
  await waitFor(() => expect(result.current.profile?.id).toBe('member'));
  await act(async () => { finishAdmin(profile('admin','admin')); await adminLookup; });
  expect(result.current.profile?.role).toBe('user');
  expect(result.current.session?.user.id).toBe('member');
});

test('profile failure fails closed and retry restores the account', async () => {
  jest.mocked(loadProfile).mockRejectedValueOnce(new Error('Profile unavailable')).mockResolvedValue(profile('admin','admin'));
  const { result } = await renderHook(useAuth, { wrapper });
  await waitFor(() => expect(result.current.error).toBe('Profile unavailable'));
  expect(result.current.profile).toBeNull();
  expect(result.current.loading).toBe(false);
  await act(() => result.current.retry());
  await waitFor(() => expect(result.current.profile?.role).toBe('admin'));
  expect(result.current.error).toBeNull();
});
