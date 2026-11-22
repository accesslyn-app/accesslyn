import { beforeEach, expect, jest, test } from '@jest/globals';
import { register, requestPasswordReset, signIn, updatePassword, changePassword, changeEmail, resendConfirmation, signOut } from '@/services/authService';

type Result = { error: unknown; data: { session: object | null } };
const mockAuth = {
  signUp: jest.fn<(...args: unknown[]) => Promise<Result>>(),
  signInWithPassword: jest.fn<(...args: unknown[]) => Promise<Result>>(),
  resetPasswordForEmail: jest.fn<(...args: unknown[]) => Promise<Result>>(),
  getUser: jest.fn<(...args: unknown[]) => Promise<any>>(),
  resend: jest.fn<(...args: unknown[]) => Promise<Result>>(),
  signOut: jest.fn<(...args: unknown[]) => Promise<Result>>(),
  updateUser: jest.fn<(...args: unknown[]) => Promise<Result>>(),
};
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ auth: mockAuth }) }));
jest.mock('expo-linking', () => ({
  createURL: (_path: string, options: { queryParams: { next: string } }) =>
    `accesslyn://auth/callback?next=${options.queryParams.next}`,
}));
beforeEach(() => {
  jest.clearAllMocks();
  for (const method of Object.values(mockAuth)) method.mockResolvedValue({ error: null, data: { session: null } });
});

test('registration supplies a name without trusting a client-side role', async () => {
  expect(await register(' Test Member ', ' member@example.invalid ', 'test-only-value')).toBe(false);
  expect(mockAuth.signUp).toHaveBeenCalledWith({
    email: 'member@example.invalid', password: 'test-only-value',
    options: { data: { full_name: 'Test Member' }, emailRedirectTo: 'accesslyn://auth/callback?next=welcome' },
  });
});

test('duplicate registration details are not exposed to the user', async () => {
  mockAuth.signUp.mockResolvedValue({ error: new Error('User already exists'), data: { session: null } });
  await expect(register('Test', 'member@example.invalid', 'test-only-value')).rejects.toThrow('We could not complete registration.');
});

test('invalid login receives a safe message instead of server details', async () => {
  mockAuth.signInWithPassword.mockResolvedValue({ error: new Error('Internal authentication detail'), data: { session: null } });
  await expect(signIn('member@example.invalid', 'incorrect-test-value')).rejects.toThrow('Sign-in failed. Check your email and password');
});

test('password reset sends the recovery callback and normalizes the address', async () => {
  await requestPasswordReset(' member@example.invalid ');
  expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledWith('member@example.invalid', { redirectTo: 'accesslyn://auth/callback?next=recovery' });
});

test('password-update failure reports a recovery path without leaking server details', async () => {
  mockAuth.updateUser.mockResolvedValue({ error: new Error('Expired recovery token'), data: { session: null } });
  await expect(updatePassword('test-only-value')).rejects.toThrow('We could not update the password. Request a fresh reset link');
});

test('signup email throttling gives an actionable non-enumerating response', async () => {
  mockAuth.signUp.mockResolvedValue({ error: { code: 'over_email_send_rate_limit', status: 429 }, data: { session: null } });
  await expect(register('Test', 'member@example.invalid', 'test-only-value')).rejects.toThrow('Too many email requests. Please wait');
});

test('recovery email throttling explains why another request cannot be sent', async () => {
  mockAuth.resetPasswordForEmail.mockResolvedValue({ error: { status: 429 }, data: { session: null } });
  await expect(requestPasswordReset('member@example.invalid')).rejects.toThrow('Too many email requests. Please wait');
});


test('changing a password verifies the current password before any update', async () => {
  mockAuth.getUser.mockResolvedValue({ error: null, data: { user: { email: 'member@example.invalid' } } });
  mockAuth.signInWithPassword.mockResolvedValueOnce({ error: new Error('Wrong password'), data: { session: null } });
  await expect(changePassword('wrong', 'new-secret')).rejects.toThrow('Your current password could not be verified');
  expect(mockAuth.updateUser).not.toHaveBeenCalled();
  await changePassword('correct', 'new-secret');
  expect(mockAuth.signInWithPassword).toHaveBeenLastCalledWith({ email: 'member@example.invalid', password: 'correct' });
  expect(mockAuth.updateUser).toHaveBeenCalledWith({ current_password: 'correct', password: 'new-secret' });
});
test('email updates use confirmation redirects and never directly mark an address verified', async () => {
  await changeEmail(' new@example.invalid ');
  expect(mockAuth.updateUser).toHaveBeenCalledWith({ email: 'new@example.invalid' }, { emailRedirectTo: 'accesslyn://auth/callback?next=welcome' });
});
test('resend avoids exposing whether an account exists and logout only affects this device', async () => {
  await resendConfirmation(' member@example.invalid ');
  expect(mockAuth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'member@example.invalid', options: { emailRedirectTo: 'accesslyn://auth/callback?next=welcome' } });
  await signOut();
  expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
});


test('only an unconfirmed sign-in requests confirmation automatically and repeated attempts do not send duplicate emails', async () => {
  mockAuth.signInWithPassword.mockResolvedValue({ error: { code: 'email_not_confirmed' }, data: { session: null } });
  expect(await signIn(' pending@example.invalid ', 'test-only-value')).toBe('confirmation-required');
  expect(mockAuth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'pending@example.invalid', options: { emailRedirectTo: 'accesslyn://auth/callback?next=welcome' } });
  await signIn('pending@example.invalid', 'test-only-value');
  expect(mockAuth.resend).toHaveBeenCalledTimes(1);
});
test('confirmed accounts sign in and incorrect credentials never send confirmation emails', async () => {
  expect(await signIn('confirmed@example.invalid', 'test-only-value')).toBe('signed-in');
  expect(mockAuth.resend).not.toHaveBeenCalled();
  mockAuth.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials' }, data: { session: null } });
  await expect(signIn('unknown@example.invalid', 'incorrect')).rejects.toThrow('Sign-in failed');
  expect(mockAuth.resend).not.toHaveBeenCalled();
});
test('automatic confirmation respects mail throttling rather than pretending delivery succeeded', async () => {
  mockAuth.signInWithPassword.mockResolvedValue({ error: { code: 'email_not_confirmed' }, data: { session: null } });
  mockAuth.resend.mockResolvedValue({ error: { status: 429 }, data: { session: null } });
  await expect(signIn('throttled@example.invalid', 'test-only-value')).rejects.toThrow('Too many email requests');
});
