'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

// Voice in the chat with the browser's own speech services (Web Speech API): dictation through speech recognition and
// reading replies aloud through speech synthesis. Nothing goes through Lancity or the AI provider. Chrome and Edge send
// dictated audio to their own speech service; Firefox has no speech recognition, so dictation is not offered there.

/** The parts of the Web Speech API the chat uses (not in every TypeScript DOM library). */
type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult:
    | ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void)
    | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
}
type RecognitionClass = new () => Recognition

const recognitionClass = () =>
  typeof window === 'undefined'
    ? undefined
    : ((window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecognitionClass }).webkitSpeechRecognition)

/** The speech language for the interface language. */
export const speechLang = (locale: string) => ({ vi: 'vi-VN', en: 'en-US', ja: 'ja-JP' })[locale] ?? locale

const noSubscribe = () => () => undefined
/** Whether this browser can take dictation (false on the server render). */
export const useCanDictate = () =>
  useSyncExternalStore(
    noSubscribe,
    () => Boolean(recognitionClass()),
    () => false
  )
/** Whether this browser can read aloud. */
export const useCanSpeak = () =>
  useSyncExternalStore(
    noSubscribe,
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    () => false
  )

/**
 * Dictation: `start` listens until the speaker pauses; `onText` gets the words so far (`final` once they are settled)
 * and `onEnd` the whole text when listening stops.
 */
export function useDictation(
  lang: string,
  handlers: {
    onText?: (text: string, final: boolean) => void
    onEnd?: (text: string) => void
    onError?: (error: string) => void
  }
) {
  const [listening, setListening] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })
  const stop = useCallback(() => recognition.current?.stop(), [])
  const start = useCallback(() => {
    const Recognizer = recognitionClass()
    if (!Recognizer || recognition.current) return
    const current = new Recognizer()
    current.lang = lang
    current.interimResults = true
    current.continuous = false
    let settled = ''
    let heard = ''
    current.onresult = event => {
      let interim = ''
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index]
        if (result.isFinal) settled += result[0].transcript
        else interim += result[0].transcript
      }
      heard = `${settled}${interim}`.trim()
      latest.current.onText?.(heard, !interim)
    }
    current.onerror = event => {
      // Silence and a stop by the member are normal ends.
      if (event.error !== 'no-speech' && event.error !== 'aborted') latest.current.onError?.(event.error)
    }
    current.onend = () => {
      recognition.current = null
      setListening(false)
      latest.current.onEnd?.(heard)
    }
    recognition.current = current
    setListening(true)
    current.start()
  }, [lang])
  useEffect(() => () => recognition.current?.abort(), [])
  return { listening, start, stop }
}

/** Markdown as words to read: code blocks, link targets and markup left out. */
export function speakableText(markdown: string) {
  return markdown
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, ' ')
    .replace(/[#*_`>|~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// One utterance at a time across the page; the id says which message is being read.
let speakingId: string | null = null
let current: SpeechSynthesisUtterance | null = null
const speakListeners = new Set<() => void>()
const setSpeaking = (id: string | null) => {
  speakingId = id
  speakListeners.forEach(listener => listener())
}

/** The id of the message being read aloud, or null. */
export const useSpeakingId = () =>
  useSyncExternalStore(
    listener => {
      speakListeners.add(listener)
      return () => speakListeners.delete(listener)
    },
    () => speakingId,
    () => null
  )

/** Read `text` aloud in `lang` (a voice of that language when the system has one); `onEnd` when it is done. */
export function speak(id: string, text: string, lang: string, onEnd?: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return onEnd?.()
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(speakableText(text))
  utterance.lang = lang
  const voice = window.speechSynthesis
    .getVoices()
    .find(item => item.lang.replace('_', '-').startsWith(lang.slice(0, 2)))
  if (voice) utterance.voice = voice
  // A reading that was stopped or replaced ends quietly.
  const done = () => {
    if (current !== utterance) return
    current = null
    setSpeaking(null)
    onEnd?.()
  }
  utterance.onend = done
  utterance.onerror = done
  current = utterance
  setSpeaking(id)
  window.speechSynthesis.speak(utterance)
}

export function stopSpeaking() {
  current = null
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  setSpeaking(null)
}
