import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Bluetooth, Power, SlidersHorizontal, Volume2 } from 'lucide-react';
import { MicEngine } from './audio/MicEngine';
import {
  AudioDeviceOption,
  AudioProcessingSettings,
  DEFAULT_SETTINGS,
  LiveMeterData,
  TriggerMode,
} from './audio/types';
import { BluetoothSheet, NoiseFilterLevel } from './components/BluetoothSheet';
import { MicButton } from './components/MicButton';

const STORAGE_KEY = 'vozlive_simple_v3';

const FILTER_THRESHOLD_MAP: Record<NoiseFilterLevel, number> = {
  low: -43,
  medium: -34,
  high: -26,
};

interface StoredConfig {
  gain: number;
  mode: TriggerMode;
  bluetoothA2dpMode: boolean;
  noiseFilterLevel: NoiseFilterLevel;
  selectedInputId: string;
  selectedOutputId: string;
}

function loadConfig(): StoredConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        gain: 0.85,
        mode: 'continuous',
        bluetoothA2dpMode: true,
        noiseFilterLevel: 'medium',
        selectedInputId: 'default',
        selectedOutputId: 'default',
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredConfig>;
    return {
      gain: typeof parsed.gain === 'number' ? parsed.gain : 0.85,
      mode: parsed.mode === 'ptt' ? 'ptt' : 'continuous',
      bluetoothA2dpMode:
        typeof parsed.bluetoothA2dpMode === 'boolean'
          ? parsed.bluetoothA2dpMode
          : true,
      noiseFilterLevel:
        parsed.noiseFilterLevel === 'low' ||
        parsed.noiseFilterLevel === 'high'
          ? parsed.noiseFilterLevel
          : 'medium',
      selectedInputId: parsed.selectedInputId || 'default',
      selectedOutputId: parsed.selectedOutputId || 'default',
    };
  } catch {
    return {
      gain: 0.85,
      mode: 'continuous',
      bluetoothA2dpMode: true,
      noiseFilterLevel: 'medium',
      selectedInputId: 'default',
      selectedOutputId: 'default',
    };
  }
}

export default function App() {
  const initial = useMemo(() => loadConfig(), []);

  const engineRef = useRef<MicEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new MicEngine();
  }

  const [gain, setGain] = useState(initial.gain);
  const [mode, setMode] = useState<TriggerMode>(initial.mode);
  const [bluetoothA2dpMode, setBluetoothA2dpMode] = useState(
    initial.bluetoothA2dpMode
  );
  const [noiseFilterLevel, setNoiseFilterLevel] = useState<NoiseFilterLevel>(
    initial.noiseFilterLevel
  );
  const [selectedInputId, setSelectedInputId] = useState(initial.selectedInputId);
  const [selectedOutputId, setSelectedOutputId] = useState(initial.selectedOutputId);

  const [inputs, setInputs] = useState<AudioDeviceOption[]>([]);
  const [outputs, setOutputs] = useState<AudioDeviceOption[]>([]);
  const [supportsOutputSelection, setSupportsOutputSelection] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);

  const [isActive, setIsActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isPttPressed, setIsPttPressed] = useState(false);
  const [isTestingTone, setIsTestingTone] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  const [meter, setMeter] = useState<LiveMeterData | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const audioSettings: AudioProcessingSettings = useMemo(
    () => ({
      ...DEFAULT_SETTINGS,
      gain,
      highpassEnabled: true,
      lowpassEnabled: true,
      compressorEnabled: true,
      noiseGateEnabled: true,
      noiseGateThresholdDb: FILTER_THRESHOLD_MAP[noiseFilterLevel],
      echoCancellation: !bluetoothA2dpMode,
      noiseSuppression: !bluetoothA2dpMode,
      autoGainControl: !bluetoothA2dpMode,
    }),
    [gain, noiseFilterLevel, bluetoothA2dpMode]
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          gain,
          mode,
          bluetoothA2dpMode,
          noiseFilterLevel,
          selectedInputId,
          selectedOutputId,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [
    gain,
    mode,
    bluetoothA2dpMode,
    noiseFilterLevel,
    selectedInputId,
    selectedOutputId,
  ]);

  const refreshDevices = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const result = await engine.enumerateDevices();
      setInputs(result.inputs);
      setOutputs(result.outputs);
      setSupportsOutputSelection(result.supportsOutputSelection);

      const hasLabels = result.inputs.some(
        (d) => d.label && !d.label.startsWith('Micrófono ')
      );
      if (hasLabels) setPermissionGranted(true);

      if (
        selectedInputId !== 'default' &&
        !result.inputs.some((d) => d.deviceId === selectedInputId)
      ) {
        setSelectedInputId('default');
      }
      if (
        selectedOutputId !== 'default' &&
        !result.outputs.some((d) => d.deviceId === selectedOutputId)
      ) {
        setSelectedOutputId('default');
      }
    } catch {
      // Ignore before permission
    }
  }, [selectedInputId, selectedOutputId]);

  useEffect(() => {
    void refreshDevices();
    const mediaDevices = navigator.mediaDevices;
    if (mediaDevices?.addEventListener) {
      mediaDevices.addEventListener('devicechange', refreshDevices);
      return () => {
        mediaDevices.removeEventListener('devicechange', refreshDevices);
      };
    }
  }, [refreshDevices]);

  useEffect(() => {
    return () => {
      void engineRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (isActive) {
      engineRef.current?.applySettings(audioSettings);
    }
  }, [audioSettings, isActive]);

  const startMic = useCallback(
    async (
      overrideInputId?: string,
      overrideOutputId?: string,
      overrideSettings?: AudioProcessingSettings,
      startMuted?: boolean
    ) => {
      const engine = engineRef.current;
      if (!engine) return;

      setErrorMsg(null);
      setIsStarting(true);

      try {
        const shouldStartMuted = startMuted ?? mode === 'ptt';
        await engine.start({
          inputDeviceId: overrideInputId ?? selectedInputId,
          outputDeviceId: overrideOutputId ?? selectedOutputId,
          settings: overrideSettings ?? audioSettings,
          startMuted: shouldStartMuted,
          onMeter: (data) => setMeter(data),
          onError: (msg) => {
            setErrorMsg(msg);
            setIsActive(false);
            setIsMuted(false);
            setIsPttPressed(false);
            setMeter(null);
          },
        });
        setIsActive(true);
        setIsMuted(shouldStartMuted);
        setPermissionGranted(true);
        await refreshDevices();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'No se pudo activar el micrófono.';
        setErrorMsg(message);
        setIsActive(false);
      } finally {
        setIsStarting(false);
      }
    },
    [selectedInputId, selectedOutputId, audioSettings, mode, refreshDevices]
  );

  const stopMic = useCallback(async () => {
    await engineRef.current?.stop();
    setIsActive(false);
    setIsMuted(false);
    setIsPttPressed(false);
    setMeter(null);
  }, []);

  const handleToggleMic = async () => {
    if (isStarting) return;
    if (isActive) {
      await stopMic();
    } else {
      await startMic(selectedInputId, selectedOutputId, audioSettings, false);
    }
  };

  const handlePttStart = async () => {
    if (isStarting) return;
    if (!isActive) {
      await startMic(selectedInputId, selectedOutputId, audioSettings, true);
      return;
    }
    setIsPttPressed(true);
    setIsMuted(false);
    engineRef.current?.setMuted(false);
  };

  const handlePttEnd = () => {
    if (!isActive || mode !== 'ptt') return;
    setIsPttPressed(false);
    setIsMuted(true);
    engineRef.current?.setMuted(true);
  };

  const handleSwitchMode = (nextMode: TriggerMode) => {
    setMode(nextMode);
    if (isActive) {
      const nextMuted = nextMode === 'ptt';
      setIsMuted(nextMuted);
      setIsPttPressed(false);
      engineRef.current?.setMuted(nextMuted);
    }
  };

  const handleSelectInput = async (deviceId: string) => {
    setSelectedInputId(deviceId);
    if (isActive) {
      await startMic(deviceId, selectedOutputId, audioSettings, isMuted);
    }
  };

  const handleSelectOutput = async (deviceId: string) => {
    setSelectedOutputId(deviceId);
    if (isActive && engineRef.current) {
      try {
        await engineRef.current.routeOutput(deviceId);
      } catch {
        setErrorMsg('No se pudo cambiar la salida de audio.');
      }
    }
  };

  const handleToggleBluetoothA2dpMode = () => {
    const next = !bluetoothA2dpMode;
    setBluetoothA2dpMode(next);
    if (isActive) {
      const nextSettings: AudioProcessingSettings = {
        ...audioSettings,
        echoCancellation: !next,
        noiseSuppression: !next,
        autoGainControl: !next,
      };
      void startMic(selectedInputId, selectedOutputId, nextSettings, isMuted);
    }
  };

  const handleRequestPermission = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      stream.getTracks().forEach((t) => t.stop());
      setPermissionGranted(true);
      await refreshDevices();
    } catch {
      setErrorMsg('Permiso de micrófono denegado en el navegador.');
    }
  };

  const handlePlayTestTone = async () => {
    if (isTestingTone || !engineRef.current) return;
    setErrorMsg(null);
    setIsTestingTone(true);
    try {
      await engineRef.current.playTestChime(selectedOutputId);
    } catch {
      setErrorMsg('No se pudo reproducir el tono de prueba.');
    } finally {
      setTimeout(() => setIsTestingTone(false), 700);
    }
  };

  const outputLabel = useMemo(() => {
    if (selectedOutputId === 'default') {
      const detectedBt = outputs.find((d) => d.isLikelyBluetooth);
      return detectedBt ? detectedBt.label : 'Altavoz Bluetooth / sistema';
    }
    return (
      outputs.find((d) => d.deviceId === selectedOutputId)?.label ||
      'Altavoz seleccionado'
    );
  }, [outputs, selectedOutputId]);

  const headline = isActive
    ? mode === 'ptt'
      ? isPttPressed
        ? 'Hablando al altavoz'
        : 'Mantén pulsado para hablar'
      : 'Micrófono en vivo'
    : mode === 'ptt'
    ? 'Toca para activar'
    : 'Toca para encender';

  return (
    <div className="min-h-[100dvh] bg-black text-[#F4F5F7] flex flex-col justify-between">
      {/* Minimal Header */}
      <header className="w-full max-w-4xl mx-auto px-5 pt-5 pb-2 flex items-center justify-between gap-6">
        <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          VozLive
        </span>

        <button
          type="button"
          onClick={() => setIsSheetOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#14161B] hover:bg-[#1E2128] border border-white/[0.08] text-xs font-medium text-[#E5E7EB] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Bluetooth className="w-4 h-4 text-[#60A5FA]" />
          <span>Bluetooth</span>
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#8E96A4]" />
        </button>
      </header>

      {/* Main Centered Microphone Stage */}
      <main className="flex-1 w-full max-w-md mx-auto px-6 py-3 flex flex-col items-center justify-center gap-5">
        {errorMsg && (
          <div
            role="alert"
            className="w-full rounded-2xl bg-[#F94F3B]/15 border border-[#F94F3B]/40 p-3.5 flex items-start gap-2.5 text-xs text-[#FCA5A5]"
          >
            <AlertCircle className="w-4 h-4 text-[#F94F3B] shrink-0 mt-0.5" />
            <span className="flex-1">{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-white/80 hover:text-white font-medium shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}

        <div className="text-center space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
            {headline}
          </h1>
          <p className="text-xs text-[#8E96A4] truncate max-w-[280px] mx-auto">
            {outputLabel}
          </p>
        </div>

        {/* Simple Continuous vs Push-to-Talk Mode Switch */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#121418] border border-white/[0.07] w-full max-w-[280px]">
          <button
            type="button"
            onClick={() => handleSwitchMode('continuous')}
            className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'continuous'
                ? 'bg-[#23262E] text-white'
                : 'text-[#8E96A4] hover:text-white'
            }`}
          >
            Continuo
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('ptt')}
            className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'ptt'
                ? 'bg-[#23262E] text-white'
                : 'text-[#8E96A4] hover:text-white'
            }`}
          >
            Pulsar para hablar
          </button>
        </div>

        <MicButton
          mode={mode}
          isActive={isActive}
          isMuted={isMuted}
          isStarting={isStarting}
          isPttPressed={isPttPressed}
          voiceLevel={meter?.normalizedLevel ?? 0}
          isClipping={Boolean(meter?.isClipping)}
          onToggle={handleToggleMic}
          onPttStart={handlePttStart}
          onPttEnd={handlePttEnd}
        />

        {mode === 'ptt' && isActive && (
          <button
            type="button"
            onClick={stopMic}
            className="min-h-[40px] px-4 rounded-xl bg-[#14161B] hover:bg-[#1E2128] border border-white/[0.08] text-xs font-medium text-[#9CA3AF] hover:text-white transition-colors flex items-center gap-1.5"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Apagar micrófono</span>
          </button>
        )}

        {isActive && !isMuted && meter?.isClipping && (
          <p className="text-xs font-medium text-[#F59E0B] text-center">
            Señal muy alta — baja el volumen o aléjate del altavoz
          </p>
        )}
      </main>

      {/* Bottom Thumb-Zone Controls */}
      <footer className="w-full max-w-md mx-auto px-6 pb-8 pt-2 space-y-4 pb-safe">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <label htmlFor="simple-volume" className="font-medium text-[#E5E7EB]">
              Volumen
            </label>
            <span className="font-mono-tabular">
              {Math.round(gain * 100)}%
            </span>
          </div>
          <input
            id="simple-volume"
            type="range"
            min={0}
            max={2.0}
            step={0.05}
            value={gain}
            onChange={(e) => setGain(parseFloat(e.target.value))}
            className="console-slider w-full h-8"
          />
        </div>

        <div className="flex items-center justify-center gap-6 pt-1">
          <button
            type="button"
            onClick={handlePlayTestTone}
            disabled={isTestingTone}
            className="min-h-[44px] px-3 text-xs font-medium text-[#9CA3AF] hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Volume2 className="w-4 h-4 text-[#10B981]" />
            <span>{isTestingTone ? 'Sonando...' : 'Probar altavoz'}</span>
          </button>

          <span className="text-white/15" aria-hidden="true">
            ·
          </span>

          <button
            type="button"
            onClick={() => setIsSheetOpen(true)}
            className="min-h-[44px] px-3 text-xs font-medium text-[#9CA3AF] hover:text-white transition-colors whitespace-nowrap"
          >
            Filtro y dispositivos
          </button>
        </div>
      </footer>

      <BluetoothSheet
        isOpen={isSheetOpen}
        onClose={() => setIsSheetOpen(false)}
        inputs={inputs}
        outputs={outputs}
        selectedInputId={selectedInputId}
        selectedOutputId={selectedOutputId}
        supportsOutputSelection={supportsOutputSelection}
        permissionGranted={permissionGranted}
        bluetoothA2dpMode={bluetoothA2dpMode}
        noiseFilterLevel={noiseFilterLevel}
        isTestingTone={isTestingTone}
        onSelectInput={handleSelectInput}
        onSelectOutput={handleSelectOutput}
        onToggleBluetoothA2dpMode={handleToggleBluetoothA2dpMode}
        onSelectNoiseFilter={setNoiseFilterLevel}
        onRefreshDevices={refreshDevices}
        onRequestPermission={handleRequestPermission}
        onPlayTestTone={handlePlayTestTone}
      />
    </div>
  );
}
