import { Bluetooth, Mic, RefreshCw, Speaker, Volume2, X } from 'lucide-react';
import { AudioDeviceOption } from '../audio/types';

export type NoiseFilterLevel = 'low' | 'medium' | 'high';

interface BluetoothSheetProps {
  isOpen: boolean;
  onClose: () => void;
  inputs: AudioDeviceOption[];
  outputs: AudioDeviceOption[];
  selectedInputId: string;
  selectedOutputId: string;
  supportsOutputSelection: boolean;
  permissionGranted: boolean;
  bluetoothA2dpMode: boolean;
  noiseFilterLevel: NoiseFilterLevel;
  isTestingTone: boolean;
  onSelectInput: (deviceId: string) => void;
  onSelectOutput: (deviceId: string) => void;
  onToggleBluetoothA2dpMode: () => void;
  onSelectNoiseFilter: (level: NoiseFilterLevel) => void;
  onRefreshDevices: () => void;
  onRequestPermission: () => void;
  onPlayTestTone: () => void;
}

export function BluetoothSheet({
  isOpen,
  onClose,
  inputs,
  outputs,
  selectedInputId,
  selectedOutputId,
  supportsOutputSelection,
  permissionGranted,
  bluetoothA2dpMode,
  noiseFilterLevel,
  isTestingTone,
  onSelectInput,
  onSelectOutput,
  onToggleBluetoothA2dpMode,
  onSelectNoiseFilter,
  onRefreshDevices,
  onRequestPermission,
  onPlayTestTone,
}: BluetoothSheetProps) {
  if (!isOpen) return null;

  const filterLevels: { id: NoiseFilterLevel; label: string }[] = [
    { id: 'low', label: 'Suave' },
    { id: 'medium', label: 'Normal' },
    { id: 'high', label: 'Fuerte' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bluetooth-sheet-title"
    >
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full sm:max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#111215] border border-white/10 p-5 sm:p-6 space-y-5 pb-safe">
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Bluetooth className="w-5 h-5 text-[#60A5FA]" />
            <h2
              id="bluetooth-sheet-title"
              className="font-display text-lg font-semibold text-white"
            >
              Bluetooth y audio
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ajustes"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#D1D5DB] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!permissionGranted && (
          <div className="rounded-2xl bg-[#181A1F] border border-white/[0.08] p-4 flex items-center justify-between gap-3">
            <p className="text-xs text-[#A1A8B3] leading-relaxed">
              Activa el permiso para ver el nombre de tu micrófono y altavoz.
            </p>
            <button
              type="button"
              onClick={onRequestPermission}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Detectar
            </button>
          </div>
        )}

        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="sheet-mic-select"
                className="flex items-center gap-2 text-sm font-medium text-[#E5E7EB]"
              >
                <Mic className="w-4 h-4 text-[#F94F3B]" />
                <span>Micrófono</span>
              </label>
              <button
                type="button"
                onClick={onRefreshDevices}
                className="min-h-[36px] px-2.5 text-xs text-[#9CA3AF] hover:text-white flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Actualizar</span>
              </button>
            </div>

            <select
              id="sheet-mic-select"
              value={selectedInputId}
              onChange={(e) => onSelectInput(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#090A0C] border border-white/10 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#F94F3B]"
            >
              <option value="default">Micrófono del celular (recomendado)</option>
              {inputs
                .filter((d) => d.deviceId !== 'default')
                .map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="sheet-speaker-select"
              className="flex items-center gap-2 text-sm font-medium text-[#E5E7EB]"
            >
              <Speaker className="w-4 h-4 text-[#10B981]" />
              <span>Altavoz Bluetooth</span>
            </label>

            {supportsOutputSelection && outputs.length > 0 ? (
              <select
                id="sheet-speaker-select"
                value={selectedOutputId}
                onChange={(e) => onSelectOutput(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#090A0C] border border-white/10 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#F94F3B]"
              >
                <option value="default">
                  Salida del sistema (Bluetooth conectado)
                </option>
                {outputs
                  .filter((d) => d.deviceId !== 'default')
                  .map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label}
                    </option>
                  ))}
              </select>
            ) : (
              <p className="text-xs text-[#9CA3AF] rounded-xl bg-[#090A0C] border border-white/[0.06] p-3.5 leading-relaxed">
                El sonido saldrá automáticamente por el altavoz Bluetooth conectado en los ajustes de tu celular.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onPlayTestTone}
            disabled={isTestingTone}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#1B1E24] hover:bg-[#23272F] text-sm font-medium text-white transition-colors flex items-center justify-center gap-2"
          >
            <Volume2 className="w-4 h-4 text-[#10B981]" />
            <span>
              {isTestingTone ? 'Sonando tono de prueba...' : 'Probar altavoz Bluetooth'}
            </span>
          </button>

          {/* Noise Gate Level */}
          <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
            <div>
              <div className="text-sm font-medium text-white">
                Filtro de ruido y eco
              </div>
              <div className="text-xs text-[#8E96A4]">
                Silencia el ruido ambiental cuando no estás hablando
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {filterLevels.map((lvl) => {
                const active = noiseFilterLevel === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => onSelectNoiseFilter(lvl.id)}
                    className={`min-h-[44px] rounded-xl text-xs font-semibold transition-colors border ${
                      active
                        ? 'bg-[#F94F3B]/15 border-[#F94F3B] text-white'
                        : 'bg-[#090A0C] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {lvl.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={bluetoothA2dpMode}
            onClick={onToggleBluetoothA2dpMode}
            className="w-full min-h-[52px] flex items-center justify-between gap-4 pt-3 border-t border-white/[0.08] text-left"
          >
            <div>
              <div className="text-sm font-medium text-white">
                Priorizar altavoz Bluetooth (A2DP)
              </div>
              <div className="text-xs text-[#8E96A4]">
                Evita que el celular regrese el sonido a su bocina interna
              </div>
            </div>
            <div
              className={`relative shrink-0 w-12 h-7 rounded-full transition-colors ${
                bluetoothA2dpMode ? 'bg-[#10B981]' : 'bg-[#262B35]'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform ${
                  bluetoothA2dpMode ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </div>
          </button>
        </div>

        <p className="text-xs text-[#8E96A4] leading-relaxed pt-2 border-t border-white/[0.06]">
          Nota sobre el retraso: la app procesa tu voz sin demora (~5 ms), pero el protocolo Bluetooth estándar añade por hardware entre 120 y 200 ms. Si necesitas respuesta instantánea sin retraso alguno, conecta el altavoz por cable AUX.
        </p>
      </div>
    </div>
  );
}
