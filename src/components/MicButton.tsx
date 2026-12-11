interface MicButtonProps {
  mode: 'continuous' | 'ptt';
  isActive: boolean;
  isMuted: boolean;
  isStarting: boolean;
  isPttPressed: boolean;
  voiceLevel: number; // 0 to 1
  isClipping: boolean;
  onToggle: () => void;
  onPttStart: () => void;
  onPttEnd: () => void;
}

export function MicButton({
  mode,
  isActive,
  isMuted,
  isStarting,
  isPttPressed,
  voiceLevel,
  isClipping,
  onToggle,
  onPttStart,
  onPttEnd,
}: MicButtonProps) {
  const isTransmitting = isActive && !isMuted;
  const ringScale = isTransmitting ? 1 + voiceLevel * 0.22 : 1;
  const ringOpacity = isTransmitting ? 0.18 + voiceLevel * 0.45 : 0;

  const statusLabel = isStarting
    ? 'Iniciando...'
    : mode === 'ptt'
    ? !isActive
      ? 'Activar'
      : isPttPressed
      ? 'Hablando'
      : 'Mantén pulsado'
    : isActive
    ? 'Encendido'
    : 'Apagado';

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      {/* Real-time voice reactive halo (only visible when transmitting voice) */}
      <div
        aria-hidden="true"
        style={{
          transform: `scale(${ringScale})`,
          opacity: ringOpacity,
        }}
        className={`pointer-events-none absolute w-56 h-56 sm:w-64 sm:h-64 rounded-full transition-transform duration-75 ${
          isClipping ? 'bg-[#F59E0B]' : 'bg-[#F94F3B]'
        } blur-2xl`}
      />

      {/* Sculpted Microphone Power Button */}
      <button
        type="button"
        onClick={mode === 'continuous' ? onToggle : undefined}
        onPointerDown={mode === 'ptt' ? onPttStart : undefined}
        onPointerUp={mode === 'ptt' ? onPttEnd : undefined}
        onPointerLeave={mode === 'ptt' ? onPttEnd : undefined}
        onPointerCancel={mode === 'ptt' ? onPttEnd : undefined}
        onContextMenu={(e) => e.preventDefault()}
        disabled={isStarting}
        aria-pressed={isTransmitting}
        aria-label={
          mode === 'ptt'
            ? 'Mantén pulsado para hablar'
            : isActive
            ? 'Apagar micrófono'
            : 'Encender micrófono'
        }
        className={`group relative w-52 h-72 sm:w-56 sm:h-80 rounded-[112px] flex flex-col items-center justify-between py-7 px-6 touch-none select-none transition-all duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F94F3B] focus-visible:ring-offset-4 focus-visible:ring-offset-black ${
          isTransmitting
            ? 'bg-gradient-to-b from-[#23262E] via-[#17191F] to-[#111318] border border-[#F94F3B]/65 shadow-[0_0_50px_rgba(249,79,59,0.22),inset_0_1px_1px_rgba(255,255,255,0.14)]'
            : 'bg-gradient-to-b from-[#191B20] via-[#121317] to-[#0B0C0F] border border-white/[0.1] shadow-[0_20px_50px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.08)] hover:border-white/20'
        }`}
      >
        {/* Top Microphone Grille Capsule */}
        <div
          className={`relative w-28 h-32 sm:w-32 sm:h-36 rounded-full overflow-hidden border transition-colors duration-200 flex items-center justify-center ${
            isTransmitting
              ? 'border-[#F94F3B]/50 bg-[#1B1517]'
              : 'border-white/[0.1] bg-[#14161A]'
          }`}
        >
          {/* Metallic Acoustic Mesh SVG */}
          <svg
            viewBox="0 0 120 140"
            className="w-full h-full opacity-90"
            aria-hidden="true"
          >
            <defs>
              <pattern
                id="mic-mesh"
                width="10"
                height="10"
                patternUnits="userSpaceOnUse"
              >
                <circle
                  cx="5"
                  cy="5"
                  r="1.9"
                  fill={isTransmitting ? '#F94F3B' : '#4B5563'}
                  fillOpacity="0.45"
                />
              </pattern>
              <radialGradient id="grille-shine" cx="35%" cy="28%" r="65%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0.55" />
              </radialGradient>
            </defs>

            <rect width="120" height="140" fill="url(#mic-mesh)" />
            <rect width="120" height="140" fill="url(#grille-shine)" />

            {/* Horizontal metallic collar band */}
            <rect
              x="0"
              y="66"
              width="120"
              height="8"
              fill={isTransmitting ? '#F94F3B' : '#2C303A'}
              fillOpacity={isTransmitting ? '0.65' : '0.85'}
            />
          </svg>
        </div>

        {/* Center Collar Ring */}
        <div
          aria-hidden="true"
          className={`w-24 h-1.5 rounded-full transition-colors duration-200 ${
            isTransmitting ? 'bg-[#F94F3B]' : 'bg-white/[0.12]'
          }`}
        />

        {/* Integrated Tactile Power Switch on Mic Shaft */}
        <div className="flex flex-col items-center gap-2">
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all duration-200 ${
              isTransmitting
                ? 'bg-[#F94F3B] border-[#FF7B6B] text-white shadow-[0_0_24px_rgba(249,79,59,0.65)]'
                : 'bg-[#1D2027] border-white/[0.12] text-[#9CA3AF] group-hover:text-white group-hover:border-white/25'
            }`}
          >
            {/* Classic Power Icon */}
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-6 h-6"
              aria-hidden="true"
            >
              <path d="M12 2v10" />
              <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
            </svg>
          </div>
          <span
            className={`text-xs font-medium tracking-wide ${
              isTransmitting ? 'text-white' : 'text-[#8E96A4]'
            }`}
          >
            {statusLabel}
          </span>
        </div>
      </button>
    </div>
  );
}
