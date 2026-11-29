// Messages between the main process and the speech worker.

export type SpeechIn =
  | { type: 'init'; modelDir: string; vadModel: string }
  /** 16 kHz mono. */
  | { type: 'audio'; samples: Float32Array }
  /** Hold-to-talk: everything between on and off is one utterance. */
  | { type: 'hold'; on: boolean }
  | { type: 'reset' }

export type SpeechOut =
  | { type: 'ready'; loadMs: number }
  | { type: 'error'; message: string }
  | { type: 'speaking'; on: boolean }
  | { type: 'text'; text: string; hold: boolean; audioMs: number; decodeMs: number }
