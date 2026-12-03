import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  platform: { OS: 'android' },
  getItemAsync: vi.fn(), setItemAsync: vi.fn(), deleteItemAsync: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: mocks.platform }));
vi.mock('expo-secure-store', () => ({
  getItemAsync: mocks.getItemAsync, setItemAsync: mocks.setItemAsync,
  deleteItemAsync: mocks.deleteItemAsync, WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
}));

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); vi.unstubAllGlobals();
  vi.stubGlobal('__DEV__', true);
  vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://api.example.com');
  mocks.platform.OS = 'android';
  mocks.getItemAsync.mockResolvedValue(null);
  mocks.setItemAsync.mockResolvedValue(undefined);
  mocks.deleteItemAsync.mockResolvedValue(undefined);
});

describe('mobile session transport', () => {
  it('restores a saved native credential and sends it to the configured API', async () => {
    mocks.getItemAsync.mockResolvedValue(JSON.stringify({ origin: 'https://api.example.com', token: 'test-token' }));
    const fetch = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    const client = await import('../src/api');
    expect(await client.restoreToken()).toBe(true);
    await client.api('/mobile/auth/me');
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer test-token');
    expect(fetch.mock.calls[0][1].credentials).toBe('omit');
  });
  it('retains an in-memory web token during same-tab session revalidation', async () => {
    mocks.platform.OS = 'web';
    const client = await import('../src/api');
    await client.saveToken('test-token');
    expect(await client.restoreToken()).toBe(true);
    expect(mocks.getItemAsync).not.toHaveBeenCalled();
    expect(mocks.setItemAsync).not.toHaveBeenCalled();
    await client.clearToken();
    expect(await client.restoreToken()).toBe(false);
  });
  it('recovers from corrupt secure storage without a restoration loop', async () => {
    mocks.getItemAsync.mockResolvedValue('{broken');
    const client = await import('../src/api');
    expect(await client.restoreToken()).toBe(false);
    expect(mocks.deleteItemAsync).toHaveBeenCalledOnce();
  });
  it('never reuses a credential saved for another API origin', async () => {
    mocks.getItemAsync.mockResolvedValue(JSON.stringify({ origin: 'https://old.example.com', token: 'test-token' }));
    const client = await import('../src/api');
    expect(await client.restoreToken()).toBe(false);
  });
  it('keeps a credential when the network fails so restoration can be retried', async () => {
    mocks.platform.OS = 'web';
    const client = await import('../src/api');
    await client.saveToken('test-token');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(client.api('/mobile/auth/me')).rejects.toThrow('Could not connect');
    expect(await client.restoreToken()).toBe(true);
  });
  it('invalidates financial requests on 401 while bootstrap handles its own rejection', async () => {
    const client = await import('../src/api');
    await client.saveToken('test-token');
    const expire = vi.fn();
    client.setExpiredHandler(expire);
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(new Response('{}', { status: 401 }))));
    await expect(client.api('/mobile/auth/me')).rejects.toMatchObject({ status: 401 });
    expect(expire).not.toHaveBeenCalled();
    await expect(client.api('/transactions')).rejects.toMatchObject({ status: 401 });
    expect(expire).toHaveBeenCalledOnce();
  });
});
