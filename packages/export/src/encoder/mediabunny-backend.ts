/**
 * The browser backend: WebCodecs for encoding and Mediabunny (MPL-2.0, used unmodified) for the
 * MP4 container, as proved in spike 1.8. Works in Chrome, Safari, WebView2 and WKWebView.
 */
import {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  Quality,
  StreamTarget,
  VideoSample,
  VideoSampleSource,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import { aacFallbackReady } from './aac-fallback.ts';
import type { EncoderBackend, EncoderSession, SessionConfig } from './backend.ts';

/** The most written to a film's file at once. */
const WRITE_BYTES = 4 * 1024 * 1024;
/** The fewest samples of sound in a packet, by Mediabunny's own advice, with a third to spare. */
const PACKET_SAMPLES = 512;
const SPARE = 4 / 3;

export const mediabunnyBackend: EncoderBackend = {
  canEncodeVideo: (codec, width, height) =>
    canEncodeVideo(codec, { width, height, bitrate: QUALITY_HIGH }),
  // The browser's own encoder first; for AAC, where it has none, the browser version's fallback
  // (11.5, decision 0094), once its worker has loaded.
  async canEncodeAudio(codec, numberOfChannels, sampleRate) {
    const config = { numberOfChannels, sampleRate, bitrate: QUALITY_HIGH };
    if (await canEncodeAudio(codec, config)) return true;
    return codec === 'aac' && (await aacFallbackReady()) && canEncodeAudio(codec, config);
  },

  async open(config: SessionConfig): Promise<EncoderSession> {
    const { write } = config;
    const buffer = write ? null : new BufferTarget();
    // Its tables go at the start either way, so it plays before it's all read: with `write`, in
    // room kept for them, so nothing else is held.
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: write ? 'reserve' : 'in-memory' }),
      target:
        buffer ??
        new StreamTarget(
          new WritableStream({ write: ({ data, position }) => write!(position, data) }),
          { chunked: true, chunkSize: WRITE_BYTES },
        ),
    });
    let bytes = 0;
    const count = (packet: { readonly data: Uint8Array }) => {
      bytes += packet.data.byteLength;
    };
    const video = new VideoSampleSource({
      codec: 'avc',
      bitrate: config.steadyBitrate
        ? new Quality({ quality: 'high', preferBitrate: true })
        : QUALITY_HIGH,
      onEncodedPacket: count,
      keyFrameInterval: config.keyFrameSeconds,
      sizeChangeBehavior: 'deny',
    });
    output.addVideoTrack(video, {
      frameRate: config.fps,
      ...(write ? { maximumPacketCount: Math.ceil(config.seconds * config.fps) } : {}),
    });
    const audio = config.audio
      ? new AudioSampleSource({
          codec: config.audio.codec,
          bitrate: QUALITY_HIGH,
          onEncodedPacket: count,
        })
      : null;
    if (audio)
      output.addAudioTrack(
        audio,
        write
          ? {
              maximumPacketCount: Math.ceil(
                (SPARE * config.seconds * config.audio!.sampleRate) / PACKET_SAMPLES + 16,
              ),
            }
          : {},
      );
    await output.start();
    const duration = 1 / config.fps;
    return {
      async addFrame(frame, index) {
        const timestamp = index * duration;
        const sample =
          frame.kind === 'canvas'
            ? new VideoSample(frame.canvas, { timestamp, duration })
            : new VideoSample(frame.data, {
                format: 'RGBA',
                codedWidth: frame.width,
                codedHeight: frame.height,
                timestamp,
                duration,
              });
        try {
          await video.add(sample);
        } finally {
          sample.close();
        }
      },
      async addAudio(chunk) {
        if (!audio) return;
        const frames = chunk.channels[0]?.length ?? 0;
        const planar = new Float32Array(frames * chunk.channels.length);
        chunk.channels.forEach((c, i) => planar.set(c, i * frames));
        const sample = new AudioSample({
          data: planar,
          format: 'f32-planar',
          numberOfChannels: chunk.channels.length,
          sampleRate: chunk.sampleRate,
          timestamp: chunk.start,
        });
        try {
          await audio.add(sample);
        } finally {
          sample.close();
        }
      },
      bytes: () => bytes,
      async finish() {
        await output.finalize();
        return buffer && buffer.buffer!;
      },
      async cancel() {
        await output.cancel();
      },
    };
  },
};
