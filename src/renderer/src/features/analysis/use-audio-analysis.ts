import { useCallback, useEffect, useState } from 'react'
import { camelotOf } from '@shared/key'
import { ANALYSIS_MAX_SEC, initialKeyOf, isDecodable, partsOf, roundBpm, snapBpm, type AnalysisResult, type StoredRhythm } from '@shared/analysis'
import { getPack } from '@/shared/i18n'
import { useEditor } from '@/features/editor/model/store'
import { withSamples } from './decode'
import { analyzeSamples, measureTuning } from './worker-client'

export interface AudioAnalysisState {
  loading: boolean
  /** Расстройка досчитывается отдельно, когда темп и тональность уже взяты из тегов */
  tuning: boolean
  error: string | null
  result: AnalysisResult | null
  saving: boolean
  save: () => Promise<void>
  /** Исправить ошибку «в 2 раза»: ×2 или ×0.5. Значение пересчитывается и заносится в трек как после анализа. */
  scaleBpm: (factor: number) => void
}

function fromTags(bpm: number, initialKey: string): AnalysisResult {
  const parts = partsOf(initialKey)
  return {
    bpm: roundBpm(bpm),
    key: parts.key,
    scale: parts.scale,
    camelot: camelotOf(initialKey),
    initialKey
  }
}

function withDetected(stored: StoredRhythm, detected: Pick<AnalysisResult, 'bpm' | 'key' | 'scale' | 'camelot'>): AnalysisResult {
  const taggedBpm = stored.bpm && stored.bpm > 0 ? roundBpm(stored.bpm) : 0
  const taggedKey = stored.initialKey.trim()
  const analyzed: AnalysisResult = {
    ...detected,
    bpm: roundBpm(detected.bpm),
    initialKey: initialKeyOf(detected.key, detected.scale)
  }
  if (taggedBpm && taggedKey) return fromTags(taggedBpm, taggedKey)
  if (taggedBpm) return { ...analyzed, bpm: taggedBpm }
  if (taggedKey) return fromTags(analyzed.bpm, taggedKey)
  return analyzed
}

interface Loaded {
  result: AnalysisResult
  /** темп и тональность взяты из тегов: расстройку нужно досчитать отдельным проходом */
  needsTuning: boolean
}

/** Причина, по которой файл не анализируется; её текст показывается в панели. */
class Skipped extends Error {}

function skipReason(filePath: string): string | null {
  if (!isDecodable(filePath)) return getPack().rhythmUnsupported
  const track = useEditor.getState().tracks.find((item) => item.path === filePath)
  return (track?.tech.durationMs ?? 0) > ANALYSIS_MAX_SEC * 1000 ? getPack().rhythmTooLong : null
}

async function loadAnalysis(filePath: string, signal: AbortSignal): Promise<Loaded> {
  const stored = await window.musicTagEditor.readRhythm(filePath)
  const skip = skipReason(filePath)
  if (stored.bpm && stored.bpm > 0 && stored.initialKey.trim()) {
    return { result: fromTags(stored.bpm, stored.initialKey.trim()), needsTuning: !skip }
  }
  if (skip) throw new Skipped(skip)
  const detected = await withSamples(filePath, signal, analyzeSamples)
  return { result: withDetected(stored, detected), needsTuning: false }
}

async function loadTuning(filePath: string, signal: AbortSignal): Promise<number | null> {
  return (await withSamples(filePath, signal, measureTuning)).detune
}

export function useAudioAnalysis(filePath: string | null): AudioAnalysisState {
  const noteRhythm = useEditor((state) => state.noteRhythm)
  const [loading, setLoading] = useState(Boolean(filePath))
  const [tuning, setTuning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!filePath) {
      setLoading(false)
      setTuning(false)
      setError(null)
      setResult(null)
      return
    }
    let cancelled = false
    const controller = new AbortController()
    setLoading(true)
    setTuning(false)
    setError(null)
    setResult(null)
    setSaving(false)
    void loadAnalysis(filePath, controller.signal).then(
      ({ result: next, needsTuning }) => {
        if (cancelled) return
        setResult(next)
        setLoading(false)
        if (needsTuning) {
          setTuning(true)
          void loadTuning(filePath, controller.signal)
            .then(
              (detune) => {
                if (!cancelled) setResult((prev) => (prev ? { ...prev, detune } : prev))
              },
              (reason: unknown) => {
                if (!cancelled) console.error(reason)
                if (!cancelled) setResult((prev) => (prev ? { ...prev, detune: null } : prev))
              }
            )
            .finally(() => {
              if (!cancelled) setTuning(false)
            })
        }
        const current = useEditor.getState().tracks.find((track) => track.path === filePath)
        if (!current || current.tech.bpm !== next.bpm || current.tech.key !== next.initialKey) {
          noteRhythm(filePath, next.bpm, next.initialKey)
        }
      },
      (reason: unknown) => {
        if (cancelled) return
        if (!(reason instanceof Skipped)) console.error(reason)
        setError(reason instanceof Skipped ? reason.message : getPack().rhythmFail)
        setLoading(false)
      }
    )
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [filePath, noteRhythm])

  const save = useCallback(async () => {
    if (!filePath || !result || saving) return
    setSaving(true)
    setError(null)
    try {
      const [written] = await window.musicTagEditor.writeTags([
        { path: filePath, patch: {}, rhythm: { bpm: result.bpm, initialKey: result.initialKey } }
      ])
      if (!written?.ok) throw new Error(written?.error || 'write')
      useEditor.getState().rhythmSaved(filePath, result.bpm, result.initialKey)
      useEditor.getState().notify({ kind: 'ok', text: getPack().rhythmSaved })
    } catch (reason) {
      console.error(reason)
      setError(getPack().rhythmSaveFail)
      useEditor.getState().notify({ kind: 'err', text: getPack().rhythmSaveFail })
    } finally {
      setSaving(false)
    }
  }, [filePath, result, saving])

  const scaleBpm = useCallback(
    (factor: number) => {
      if (!filePath || !result) return
      const bpm = snapBpm(result.bpm * factor)
      if (!bpm) return
      setResult({ ...result, bpm })
      noteRhythm(filePath, bpm, result.initialKey)
    },
    [filePath, noteRhythm, result]
  )

  return { loading, tuning, error, result, saving, save, scaleBpm }
}