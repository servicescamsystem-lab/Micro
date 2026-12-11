import { AudioDeviceOption, AudioProcessingSettings, LiveMeterData } from './types';

type AudioContextWithSink = AudioContext & {
  setSinkId?: (sinkId: string) => Promise<void>;
  sinkId?: string;
};

type HTMLAudioElementWithSink = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

const BLUETOOTH_KEYWORDS = [
  'bluetooth',
  'bt ',
  'jbl',
  'bose',
  'sony',
  'beats',
  'airpods',
  'galaxy buds',
  'anker',
  'soundcore',
  'marshall',
  'ue ',
  'boom',
  'a2dp',
  'hands-free',
  'headset',
  'earbuds',
  'speaker',
  'altavoz',
  'bocina',
  'inalámbrico',
  'wireless',
];

const BUILTIN_KEYWORDS = [
  'built-in',
  'internal',
  'micrófono',
  'microfono',
  'phone',
  'teléfono',
  'telefono',
  'default',
  'predeterminado',
  'bottom',
  'front',
  'back',
  'speakerphone',
];

function matchesKeywords(label: string, keywords: string[]): boolean {
  const lower = label.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

const NOISE_GATE_WORKLET_CODE = `
class NoiseGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'thresholdDb', defaultValue: -35, minValue: -70, maxValue: -10 },
      { name: 'enabled', defaultValue: 1, minValue: 0, maxValue: 1 }
    ];
  }
  constructor() {
    super();
    this.envelope = 0;
    this.gain = 0;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input[0] || !output || !output[0]) return true;
    const inCh = input[0];
    const thresholdDb = parameters.thresholdDb[0];
    const enabled = parameters.enabled[0] >= 0.5;
    if (!enabled) {
      for (let ch = 0; ch < output.length; ch++) {
        const src = input[Math.min(ch, input.length - 1)];
        output[ch].set(src);
      }
      return true;
    }
    const thresholdLin = Math.pow(10, thresholdDb / 20);
    const envAttack = Math.exp(-1 / (0.004 * sampleRate));
    const envRelease = Math.exp(-1 / (0.075 * sampleRate));
    const gateAttack = Math.exp(-1 / (0.005 * sampleRate));
    const gateRelease = Math.exp(-1 / (0.12 * sampleRate));

    for (let i = 0; i < inCh.length; i++) {
      const abs = Math.abs(inCh[i]);
      if (abs > this.envelope) {
        this.envelope = envAttack * this.envelope + (1 - envAttack) * abs;
      } else {
        this.envelope = envRelease * this.envelope + (1 - envRelease) * abs;
      }
      const target = this.envelope >= thresholdLin ? 1.0 : 0.0;
      const coeff = target > this.gain ? gateAttack : gateRelease;
      this.gain = coeff * this.gain + (1 - coeff) * target;
      for (let ch = 0; ch < output.length; ch++) {
        const src = input[Math.min(ch, input.length - 1)];
        output[ch][i] = src[i] * this.gain;
      }
    }
    return true;
  }
}
registerProcessor('noise-gate-processor', NoiseGateProcessor);
`;

export class MicEngine {
  private ctx: AudioContextWithSink | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  private inputGain: GainNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private trebleFilter: BiquadFilterNode | null = null;
  private noiseGateNode: AudioWorkletNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private delayNode: DelayNode | null = null;
  private echoFeedback: GainNode | null = null;
  private echoTone: BiquadFilterNode | null = null;
  private echoWetGain: GainNode | null = null;

  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private outputAudioEl: HTMLAudioElementWithSink | null = null;

  private rafId: number | null = null;
  private peakHoldDb = -60;
  private lastPeakTimestamp = 0;
  private wakeLock: WakeLockSentinel | null = null;

  private isRunning = false;
  private isMuted = false;

  public async enumerateDevices(): Promise<{
    inputs: AudioDeviceOption[];
    outputs: AudioDeviceOption[];
    supportsOutputSelection: boolean;
  }> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return { inputs: [], outputs: [], supportsOutputSelection: false };
    }

    const rawDevices = await navigator.mediaDevices.enumerateDevices();
    const supportsCtxSink =
      typeof AudioContext !== 'undefined' &&
      'setSinkId' in AudioContext.prototype;
    const supportsElSink =
      typeof HTMLMediaElement !== 'undefined' &&
      'setSinkId' in HTMLMediaElement.prototype;
    const supportsOutputSelection = supportsCtxSink || supportsElSink;

    const inputs: AudioDeviceOption[] = [];
    const outputs: AudioDeviceOption[] = [];

    let inputCount = 1;
    let outputCount = 1;

    for (const dev of rawDevices) {
      if (dev.kind === 'audioinput') {
        const label = dev.label.trim() || `Micrófono ${inputCount++}`;
        inputs.push({
          deviceId: dev.deviceId,
          label,
          kind: 'audioinput',
          isLikelyBluetooth: matchesKeywords(label, BLUETOOTH_KEYWORDS),
          isLikelyBuiltIn: matchesKeywords(label, BUILTIN_KEYWORDS),
        });
      } else if (dev.kind === 'audiooutput') {
        const label = dev.label.trim() || `Altavoz ${outputCount++}`;
        outputs.push({
          deviceId: dev.deviceId,
          label,
          kind: 'audiooutput',
          isLikelyBluetooth: matchesKeywords(label, BLUETOOTH_KEYWORDS),
          isLikelyBuiltIn: matchesKeywords(label, BUILTIN_KEYWORDS),
        });
      }
    }

    return { inputs, outputs, supportsOutputSelection };
  }

  public async start(options: {
    inputDeviceId: string;
    outputDeviceId: string;
    settings: AudioProcessingSettings;
    startMuted?: boolean;
    onMeter: (data: LiveMeterData) => void;
    onError: (message: string) => void;
  }): Promise<void> {
    await this.stop();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Este navegador no permite acceso al micrófono. Usa Chrome, Edge o Safari en HTTPS.'
      );
    }

    // Explicitly avoid Chrome/Android communication-mode constraints when disabled
    // so Bluetooth A2DP speakers stay active instead of falling back to the phone earpiece.
    const rawConstraints = {
      echoCancellation: options.settings.echoCancellation,
      noiseSuppression: options.settings.noiseSuppression,
      autoGainControl: options.settings.autoGainControl,
      channelCount: 1,
      ...(options.settings.echoCancellation
        ? {}
        : {
            googEchoCancellation: false,
            googAutoGainControl: false,
            googNoiseSuppression: false,
            googHighpassFilter: false,
          }),
    } as MediaTrackConstraints;

    let targetInputId = options.inputDeviceId;
    if (!targetInputId || targetInputId === 'default') {
      try {
        const { inputs } = await this.enumerateDevices();
        const phoneMic =
          inputs.find(
            (d) =>
              d.deviceId !== 'default' &&
              d.deviceId !== 'communications' &&
              d.isLikelyBuiltIn &&
              !d.isLikelyBluetooth
          ) ||
          inputs.find(
            (d) =>
              d.deviceId !== 'default' &&
              d.deviceId !== 'communications' &&
              !d.isLikelyBluetooth
          );
        if (phoneMic) {
          targetInputId = phoneMic.deviceId;
        }
      } catch {
        // Ignore pre-permission enumeration failure
      }
    }

    if (targetInputId && targetInputId !== 'default') {
      rawConstraints.deviceId = { ideal: targetInputId };
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: rawConstraints,
        video: false,
      });
    } catch (err) {
      const error = err as DOMException;
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        throw new Error(
          'Permiso de micrófono denegado. Habilita el micrófono en los ajustes de tu navegador.'
        );
      }
      if (error.name === 'OverconstrainedError' || error.name === 'NotFoundError') {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: options.settings.echoCancellation,
            noiseSuppression: options.settings.noiseSuppression,
            autoGainControl: options.settings.autoGainControl,
          },
          video: false,
        });
      } else {
        throw new Error(`No se pudo iniciar el micrófono: ${error.message || 'Error desconocido'}`);
      }
    }

    this.stream = stream;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'interactive' }) as AudioContextWithSink;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.ctx = ctx;

    // Build real-time audio graph
    const source = ctx.createMediaStreamSource(stream);
    const inputGain = ctx.createGain();
    const highpass = ctx.createBiquadFilter();
    const lowpass = ctx.createBiquadFilter();
    const bass = ctx.createBiquadFilter();
    const mid = ctx.createBiquadFilter();
    const treble = ctx.createBiquadFilter();
    const compressor = ctx.createDynamicsCompressor();

    let noiseGateNode: AudioWorkletNode | null = null;
    if (ctx.audioWorklet) {
      let blobUrl = '';
      try {
        const blob = new Blob([NOISE_GATE_WORKLET_CODE], {
          type: 'application/javascript',
        });
        blobUrl = URL.createObjectURL(blob);
        await ctx.audioWorklet.addModule(blobUrl);
        noiseGateNode = new AudioWorkletNode(ctx, 'noise-gate-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        });
      } catch {
        noiseGateNode = null;
      } finally {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      }
    }

    const delayNode = ctx.createDelay(1.0);
    const echoFeedback = ctx.createGain();
    const echoTone = ctx.createBiquadFilter();
    const echoWetGain = ctx.createGain();

    const masterGain = ctx.createGain();
    const analyser = ctx.createAnalyser();

    highpass.type = 'highpass';
    highpass.Q.value = 0.707;

    lowpass.type = 'lowpass';
    lowpass.Q.value = 0.707;

    bass.type = 'lowshelf';
    bass.frequency.value = 120;

    mid.type = 'peaking';
    mid.frequency.value = 1200;
    mid.Q.value = 1.0;

    treble.type = 'highshelf';
    treble.frequency.value = 4500;

    delayNode.delayTime.value = 0.21;
    echoFeedback.gain.value = 0.28;
    echoTone.type = 'lowpass';
    echoTone.frequency.value = 2400;

    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;

    // Connect main voice chain:
    // source -> highpass (150Hz) -> lowpass (5800Hz) -> noiseGate -> inputGain -> EQ -> compressor
    source.connect(highpass);
    highpass.connect(lowpass);
    if (noiseGateNode) {
      lowpass.connect(noiseGateNode);
      noiseGateNode.connect(inputGain);
    } else {
      lowpass.connect(inputGain);
    }
    inputGain.connect(bass);
    bass.connect(mid);
    mid.connect(treble);
    treble.connect(compressor);

    // Dry path
    compressor.connect(masterGain);

    // Wet echo loop
    compressor.connect(delayNode);
    delayNode.connect(echoTone);
    echoTone.connect(echoFeedback);
    echoFeedback.connect(delayNode);
    echoTone.connect(echoWetGain);
    echoWetGain.connect(masterGain);

    masterGain.connect(analyser);

    this.source = source;
    this.inputGain = inputGain;
    this.highpass = highpass;
    this.lowpass = lowpass;
    this.bassFilter = bass;
    this.midFilter = mid;
    this.trebleFilter = treble;
    this.noiseGateNode = noiseGateNode;
    this.compressor = compressor;
    this.delayNode = delayNode;
    this.echoFeedback = echoFeedback;
    this.echoTone = echoTone;
    this.echoWetGain = echoWetGain;
    this.masterGain = masterGain;
    this.analyser = analyser;

    this.isMuted = Boolean(options.startMuted);
    this.applySettings(options.settings);

    // Configure audio output routing (Bluetooth speaker or default OS output)
    await this.routeOutput(options.outputDeviceId);

    this.isRunning = true;
    this.requestWakeLock();

    // Handle track ending unexpectedly (e.g., OS mic disconnect)
    const track = stream.getAudioTracks()[0];
    if (track) {
      track.onended = () => {
        if (this.isRunning) {
          options.onError('La entrada de micrófono se desconectó.');
          void this.stop();
        }
      };
    }

    // Start meter loop
    const waveformBuf = new Uint8Array(analyser.fftSize);
    const spectrumBuf = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (!this.isRunning || !this.analyser || !this.ctx) return;

      this.analyser.getByteTimeDomainData(waveformBuf);
      this.analyser.getByteFrequencyData(spectrumBuf);

      let sumSquares = 0;
      let peakAbs = 0;
      for (let i = 0; i < waveformBuf.length; i++) {
        const sample = (waveformBuf[i] - 128) / 128;
        const abs = Math.abs(sample);
        if (abs > peakAbs) peakAbs = abs;
        sumSquares += sample * sample;
      }

      const rms = Math.sqrt(sumSquares / waveformBuf.length);
      const rmsDb = rms > 0.0001 ? Math.max(-60, 20 * Math.log10(rms)) : -60;
      const instantPeakDb = peakAbs > 0.0001 ? Math.max(-60, 20 * Math.log10(peakAbs)) : -60;

      const now = performance.now();
      if (instantPeakDb >= this.peakHoldDb || now - this.lastPeakTimestamp > 900) {
        this.peakHoldDb = instantPeakDb;
        this.lastPeakTimestamp = now;
      }

      const normalizedLevel = Math.min(1, Math.max(0, (rmsDb + 54) / 54));
      const baseLatency =
        typeof this.ctx.baseLatency === 'number'
          ? Math.round((this.ctx.baseLatency + (this.ctx.outputLatency || 0)) * 1000)
          : null;

      options.onMeter({
        rmsDb,
        peakDb: this.peakHoldDb,
        normalizedLevel,
        isClipping: instantPeakDb > -1.5,
        waveform: new Uint8Array(waveformBuf),
        spectrum: new Uint8Array(spectrumBuf),
        latencyMs: baseLatency,
      });

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public async routeOutput(outputDeviceId: string): Promise<void> {
    if (!this.ctx || !this.analyser) return;

    // Clean up any previous media element route
    try {
      this.analyser.disconnect();
    } catch {
      // ignore if not connected
    }

    if (this.outputAudioEl) {
      this.outputAudioEl.pause();
      this.outputAudioEl.srcObject = null;
      this.outputAudioEl = null;
    }
    this.mediaDest = null;

    // If default output is chosen, auto-detect any connected Bluetooth speaker sink
    let resolvedOutputId = outputDeviceId;
    if (!resolvedOutputId || resolvedOutputId === 'default') {
      try {
        const { outputs } = await this.enumerateDevices();
        const btOutput = outputs.find(
          (d) =>
            d.deviceId !== 'default' &&
            d.deviceId !== 'communications' &&
            d.isLikelyBluetooth
        );
        if (btOutput) {
          resolvedOutputId = btOutput.deviceId;
        }
      } catch {
        // ignore
      }
    }

    // Option 1: Direct AudioContext.setSinkId (Chrome 110+, Desktop/Android)
    if (typeof this.ctx.setSinkId === 'function') {
      try {
        await this.ctx.setSinkId(
          !resolvedOutputId || resolvedOutputId === 'default' ? '' : resolvedOutputId
        );
      } catch {
        // Ignore if device is unavailable, fall back to current OS output
      }
      this.analyser.connect(this.ctx.destination);
      return;
    }

    // Option 2: HTMLAudioElement.setSinkId fallback when specific sink requested
    const testEl = document.createElement('audio') as HTMLAudioElementWithSink;
    testEl.setAttribute('playsinline', 'true');
    if (
      resolvedOutputId &&
      resolvedOutputId !== 'default' &&
      typeof testEl.setSinkId === 'function'
    ) {
      const dest = this.ctx.createMediaStreamDestination();
      this.analyser.connect(dest);
      testEl.srcObject = dest.stream;
      testEl.autoplay = true;
      await testEl.setSinkId(resolvedOutputId);
      await testEl.play();
      this.mediaDest = dest;
      this.outputAudioEl = testEl;
      return;
    }

    // Option 3: Standard OS media routing (A2DP Bluetooth when echoCancellation is false)
    this.analyser.connect(this.ctx.destination);
  }

  public applySettings(settings: AudioProcessingSettings): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.inputGain) {
      this.inputGain.gain.setTargetAtTime(settings.gain, now, 0.02);
    }
    if (this.highpass) {
      this.highpass.frequency.setTargetAtTime(
        settings.highpassEnabled ? 150 : 10,
        now,
        0.02
      );
    }
    if (this.lowpass) {
      this.lowpass.frequency.setTargetAtTime(
        settings.lowpassEnabled ? 5800 : 20000,
        now,
        0.02
      );
    }
    if (this.noiseGateNode) {
      const threshParam = this.noiseGateNode.parameters.get('thresholdDb');
      const enabledParam = this.noiseGateNode.parameters.get('enabled');
      if (threshParam) {
        threshParam.setTargetAtTime(settings.noiseGateThresholdDb, now, 0.02);
      }
      if (enabledParam) {
        enabledParam.setTargetAtTime(settings.noiseGateEnabled ? 1 : 0, now, 0.01);
      }
    }
    if (this.bassFilter) {
      this.bassFilter.gain.setTargetAtTime(settings.bassDb, now, 0.02);
    }
    if (this.midFilter) {
      this.midFilter.gain.setTargetAtTime(settings.midDb, now, 0.02);
    }
    if (this.trebleFilter) {
      this.trebleFilter.gain.setTargetAtTime(settings.trebleDb, now, 0.02);
    }
    if (this.compressor) {
      if (settings.compressorEnabled) {
        this.compressor.threshold.setTargetAtTime(-12, now, 0.02);
        this.compressor.knee.setTargetAtTime(10, now, 0.02);
        this.compressor.ratio.setTargetAtTime(8, now, 0.02);
        this.compressor.attack.setTargetAtTime(0.003, now, 0.02);
        this.compressor.release.setTargetAtTime(0.15, now, 0.02);
      } else {
        this.compressor.threshold.setTargetAtTime(0, now, 0.02);
        this.compressor.ratio.setTargetAtTime(1, now, 0.02);
      }
    }
    if (this.echoWetGain) {
      this.echoWetGain.gain.setTargetAtTime(settings.echoAmount, now, 0.02);
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 1, now, 0.015);
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.015);
    }
  }

  public async playTestChime(outputDeviceId: string): Promise<void> {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const tempCtx = new AudioCtx({ latencyHint: 'interactive' }) as AudioContextWithSink;
    if (tempCtx.state === 'suspended') {
      await tempCtx.resume();
    }

    let resolvedOutputId = outputDeviceId;
    if (!resolvedOutputId || resolvedOutputId === 'default') {
      try {
        const { outputs } = await this.enumerateDevices();
        const btOutput = outputs.find(
          (d) =>
            d.deviceId !== 'default' &&
            d.deviceId !== 'communications' &&
            d.isLikelyBluetooth
        );
        if (btOutput) {
          resolvedOutputId = btOutput.deviceId;
        }
      } catch {
        // ignore
      }
    }

    if (resolvedOutputId && resolvedOutputId !== 'default' && typeof tempCtx.setSinkId === 'function') {
      try {
        await tempCtx.setSinkId(resolvedOutputId);
      } catch {
        // fallback to default
      }
    }

    const now = tempCtx.currentTime;
    const master = tempCtx.createGain();
    master.gain.value = 0.28;

    let audioEl: HTMLAudioElementWithSink | null = null;
    const testEl = document.createElement('audio') as HTMLAudioElementWithSink;
    testEl.setAttribute('playsinline', 'true');
    if (
      resolvedOutputId &&
      resolvedOutputId !== 'default' &&
      typeof tempCtx.setSinkId !== 'function' &&
      typeof testEl.setSinkId === 'function'
    ) {
      const dest = tempCtx.createMediaStreamDestination();
      master.connect(dest);
      testEl.srcObject = dest.stream;
      await testEl.setSinkId(resolvedOutputId);
      await testEl.play();
      audioEl = testEl;
    } else {
      master.connect(tempCtx.destination);
    }

    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5
    notes.forEach((freq, idx) => {
      const osc = tempCtx.createOscillator();
      const env = tempCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      env.gain.setValueAtTime(0.0001, now + idx * 0.11);
      env.gain.exponentialRampToValueAtTime(0.45, now + idx * 0.11 + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.32);

      osc.connect(env);
      env.connect(master);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.35);
    });

    setTimeout(() => {
      if (audioEl) {
        audioEl.pause();
        audioEl.srcObject = null;
      }
      void tempCtx.close();
    }, 900);
  }

  private async requestWakeLock(): Promise<void> {
    try {
      if ('wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      // Ignore if wake lock is blocked or unsupported
    }
  }

  private async releaseWakeLock(): Promise<void> {
    try {
      if (this.wakeLock) {
        await this.wakeLock.release();
        this.wakeLock = null;
      }
    } catch {
      // Ignore
    }
  }

  public async stop(): Promise<void> {
    this.isRunning = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.outputAudioEl) {
      this.outputAudioEl.pause();
      this.outputAudioEl.srcObject = null;
      this.outputAudioEl = null;
    }

    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // ignore
      }
      this.source = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }

    if (this.ctx) {
      try {
        await this.ctx.close();
      } catch {
        // ignore
      }
      this.ctx = null;
    }

    this.inputGain = null;
    this.highpass = null;
    this.lowpass = null;
    this.bassFilter = null;
    this.midFilter = null;
    this.trebleFilter = null;
    this.noiseGateNode = null;
    this.compressor = null;
    this.delayNode = null;
    this.echoFeedback = null;
    this.echoTone = null;
    this.echoWetGain = null;
    this.masterGain = null;
    this.analyser = null;
    this.mediaDest = null;

    await this.releaseWakeLock();
  }
}
