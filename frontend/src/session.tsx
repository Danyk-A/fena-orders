import { createContext, useContext, useState, type ReactNode } from 'react';
import { STORAGE_KEYS } from './constants';

/**
 * Authentication is out of scope, so the "session" is just the e-mail the customer typed,
 * remembered in localStorage. The server still validates the e-mail on every order.
 */
interface Session {
  email: string | null;
  setEmail: (email: string | null) => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [email, setEmailState] = useState(() => localStorage.getItem(STORAGE_KEYS.email));

  const setEmail = (value: string | null) => {
    if (value) localStorage.setItem(STORAGE_KEYS.email, value);
    else localStorage.removeItem(STORAGE_KEYS.email);
    setEmailState(value);
  };

  return <SessionContext.Provider value={{ email, setEmail }}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
