import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface User {
  id: string;
  email: string;
  name: string;
}

// NOTE: This is a temporary, browser-only login used while the tools are being built.
// Passwords are stored unhashed in localStorage, so it must be replaced with a real
// auth provider before launch.
interface StoredUser extends User {
  password: string;
}

const readJson = <T,>(key: string, fallback: T): T => {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Corrupt data would otherwise crash the whole app on load.
    localStorage.removeItem(key);
    return fallback;
  }
};

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, name: string) => Promise<void>;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setUser(readJson<User | null>('trustek_user', null));
    setIsLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    // Simulate login - check if user exists in localStorage
    const users = readJson<StoredUser[]>('trustek_users', []);
    const foundUser = users.find((u) => u.email === email && u.password === password);
    
    if (!foundUser) {
      throw new Error('Invalid credentials');
    }

    const { password: _, ...userWithoutPassword } = foundUser;
    setUser(userWithoutPassword);
    localStorage.setItem('trustek_user', JSON.stringify(userWithoutPassword));
  };

  const signup = async (email: string, password: string, name: string) => {
    const users = readJson<StoredUser[]>('trustek_users', []);
    
    if (users.find((u) => u.email === email)) {
      throw new Error('User already exists');
    }

    const newUser: StoredUser = {
      id: Math.random().toString(36).substring(7),
      email,
      password,
      name,
    };

    users.push(newUser);
    localStorage.setItem('trustek_users', JSON.stringify(users));

    const { password: _, ...userWithoutPassword } = newUser;
    setUser(userWithoutPassword);
    localStorage.setItem('trustek_user', JSON.stringify(userWithoutPassword));
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('trustek_user');
  };

  return (
    <AuthContext.Provider value={{ user, login, signup, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
