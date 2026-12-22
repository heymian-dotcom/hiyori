// The signed-in AI session. Lives in memory and disappears with the sign-in.
import { createContext, useContext } from 'react'
export const Auth = createContext(null)
export const useAuth = () => useContext(Auth)
// The same session while the owner has paused AI. All rooms are closed then, but an
// appointed account can still look up who has spent what.
export const Paused = createContext(null)
