'use client'

import { createContext, useContext, type ReactNode } from 'react'

const AiEnabledContext = createContext(false)

/** Whether the workspace has an AI agent, for the AI buttons inside it (summary, editor writer, chat link). */
export function AiEnabledProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <AiEnabledContext.Provider value={enabled}>{children}</AiEnabledContext.Provider>
}

export const useAiEnabled = () => useContext(AiEnabledContext)
