import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, clearToken, restoreToken, saveToken, setExpiredHandler } from './api';

export type User = { id: string; name: string; email: string };
type SessionValue = { user: User | null; ready: boolean; restoreError: string; retry: () => Promise<void>; signIn: (email: string, password: string, name?: string) => Promise<void>; signOut: () => Promise<void> };
const Context = createContext<SessionValue>(null!);
const sessionKey = ['native-session'];
export const useSession = () => useContext(Context);
export function SessionProvider({ children }: { children: ReactNode }) {
  const query = useQueryClient();
  const [storageError, setStorageError] = useState('');
  const expire = useCallback(() => {
    // Cancel requests from the expired identity before clearing private cached data.
    void query.cancelQueries().then(async () => {
      query.removeQueries({ predicate: item => item.queryKey[0] !== 'native-session' });
      query.setQueryData(sessionKey, null);
      try { await clearToken(); }
      catch { setStorageError('Could not clear secure storage. Restart the app before signing in again.'); }
    });
  }, [query]);
  useEffect(() => setExpiredHandler(expire), [expire]);
  const bootstrap = useQuery<User | null>({ queryKey: sessionKey, retry: false, networkMode: 'always', staleTime: Infinity, queryFn: async ({ signal }) => {
    if (!(await restoreToken())) return null;
    try { return await api<User>('/mobile/auth/me', { signal }); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) { await clearToken(); return null; }
      // Network failures retain the saved credential and offer restoration retry.
      throw error;
    }
  } });
  async function retry() { setStorageError(''); await bootstrap.refetch(); }
  async function signIn(email: string, password: string, name?: string) {
    const session = await api<{ access_token: string; profile: User }>(name === undefined ? '/mobile/auth/login' : '/mobile/auth/register', { method: 'POST', body: JSON.stringify({ email: email.trim(), password, ...(name === undefined ? {} : { name: name.trim() }) }) });
    try { await saveToken(session.access_token); } catch { throw new Error('Could not save the session in secure storage. Please retry.'); }
    await query.cancelQueries(); query.removeQueries({ predicate: item => item.queryKey[0] !== 'native-session' }); setStorageError(''); query.setQueryData(sessionKey, session.profile);
  }
  async function signOut() {
    // Keep the session available for retry if server revocation fails.
    try { await api('/mobile/auth/logout', { method: 'POST', body: '{}' }); }
    catch (error) { if (!(error instanceof ApiError) || error.status !== 401) throw error; }
    await clearToken(); await query.cancelQueries(); query.removeQueries({ predicate: item => item.queryKey[0] !== 'native-session' }); query.setQueryData(sessionKey, null);
  }
  return <Context.Provider value={{ user: bootstrap.data ?? null, ready: !bootstrap.isPending, restoreError: storageError || bootstrap.error?.message || '', retry, signIn, signOut }}>{children}</Context.Provider>;
}
