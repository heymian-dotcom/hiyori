// The signed-in AI session. Lives in memory and disappears with the sign-in.
import { createContext, useContext } from 'react'
export const Auth = createContext(null)
export const useAuth = () => useContext(Auth)
