export type TriggerMode = 'continuous' | 'ptt';

export type VoicePresetId = 'clear' | 'megaphone' | 'karaoke' | 'natural';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'audiooutput';
  isLikelyBluetooth: boolean;
  isLikelyBuiltIn: boolean;
}

export interface AudioProcessingSettings {
  gain: number; // 0 to 2.0 (0.85 default)
  bassDb: number; // -12 to +12
  midDb: number; // -12 to +12
  trebleDb: number; // -12 to +12
  echoAmount: number; // 0 to 0.55
  highpassEnabled: boolean;
  lowpassEnabled: boolean;
  compressorEnabled: boolean;
  noiseGateEnabled: boolean;
  noiseGateThresholdDb: number; // -48 to -22
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

export interface VoicePreset {
  id: VoicePresetId;
  name: string;
  subtitle: string;
  settings: Partial<AudioProcessingSettings>;
}

export interface LiveMeterData {
  rmsDb: number; // -60 to 0
  peakDb: number; // -60 to 0
  normalizedLevel: number; // 0 to 1
  isClipping: boolean;
  waveform: Uint8Array;
  spectrum: Uint8Array;
  latencyMs: number | null;
}

export const VOICE_PRESETS: VoicePreset[] = [
  {
    id: 'clear',
    name: 'Voz clara',
    subtitle: 'Ideal para hablar cerca de un altavoz',
    settings: {
      gain: 0.85,
      bassDb: -2,
      midDb: 2,
      trebleDb: 1,
      echoAmount: 0,
      highpassEnabled: true,
      lowpassEnabled: true,
      compressorEnabled: true,
      noiseGateEnabled: true,
      noiseGateThresholdDb: -35,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  },
  {
    id: 'megaphone',
    name: 'Anuncio',
    subtitle: 'Mayor proyección y alcance vocal',
    settings: {
      gain: 1.25,
      bassDb: -5,
      midDb: 5,
      trebleDb: 2,
      echoAmount: 0,
      highpassEnabled: true,
      lowpassEnabled: true,
      compressorEnabled: true,
      noiseGateEnabled: true,
      noiseGateThresholdDb: -32,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  },
  {
    id: 'karaoke',
    name: 'Karaoke',
    subtitle: 'Cuerpo cálido con eco de sala',
    settings: {
      gain: 1.0,
      bassDb: 2,
      midDb: 1,
      trebleDb: 2,
      echoAmount: 0.24,
      highpassEnabled: true,
      lowpassEnabled: true,
      compressorEnabled: true,
      noiseGateEnabled: true,
      noiseGateThresholdDb: -38,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  },
  {
    id: 'natural',
    name: 'Natural',
    subtitle: 'Sin ecualización ni efectos',
    settings: {
      gain: 0.85,
      bassDb: 0,
      midDb: 0,
      trebleDb: 0,
      echoAmount: 0,
      highpassEnabled: false,
      lowpassEnabled: false,
      compressorEnabled: false,
      noiseGateEnabled: false,
      noiseGateThresholdDb: -42,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  },
];

export const DEFAULT_SETTINGS: AudioProcessingSettings = {
  gain: 0.85,
  bassDb: -1,
  midDb: 2,
  trebleDb: 0,
  echoAmount: 0,
  highpassEnabled: true,
  lowpassEnabled: true,
  compressorEnabled: true,
  noiseGateEnabled: true,
  noiseGateThresholdDb: -35,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};
