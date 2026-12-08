'use client';
import { useEffect, useRef, useState } from 'react';
import { AudioLines, Mic, Volume2 } from 'lucide-react';
import type { Api } from './shared';
import './intercom.css';

type Signal = {
  code: string;
  ice?: RTCIceServer[];
  call?: { id: string; incoming: boolean; sdp?: string; heard: boolean; live: boolean };
};
type Conversation = {
  id: string;
  incoming: boolean;
  peer?: RTCPeerConnection;
  stream?: MediaStream;
  playing?: boolean;
  answering?: boolean;
  acknowledged?: boolean;
  live?: boolean;
  seen?: boolean;
  timeout?: number;
};
type Controls = { press: () => void; release: () => void; enable: () => void };

async function localSdp(peer: RTCPeerConnection, description: RTCSessionDescriptionInit) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange', check);
        resolve();
      };
      const check = () => {
        if (peer.iceGatheringState === 'complete') done();
      };
      const timer = window.setTimeout(done, 4500);
      peer.addEventListener('icegatheringstatechange', check);
      check();
    });
  }
  return peer.localDescription?.sdp;
}

export default function Intercom({ api, doctor }: { api: Api; doctor: boolean }) {
  const controls = useRef<Controls>(null);
  const speaker = useRef<HTMLAudioElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'connecting' | 'live' | 'listening'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!window.isSecureContext || !crypto.randomUUID) {
      setMessage('يتطلب النداء صفحة آمنة (HTTPS).');
      return;
    }
    const tab = crypto.randomUUID();
    let disposed = false;
    const player = speaker.current!;
    let primingSpeaker = false;
    let microphoneGranted = false;
    let requestingMicrophone = false;
    let pressing = false;
    let speakerReady = false;
    let attempt = 0;
    let current: Conversation | undefined;
    let timer: number | undefined;
    let online = false;
    const send = (type: string, extra: object = {}) =>
      api<Signal>('intercom', { tab, type, ...extra });
    const show = (text: string) => {
      if (!disposed) setMessage(text);
    };
    const stop = (announce = true) => {
      const call = current;
      current = undefined;
      if (call) {
        clearTimeout(call.timeout);
        for (const track of call.stream?.getTracks() || []) track.stop();
        if (call.incoming) {
          player.pause();
          player.srcObject = null;
        }
        call.peer?.close();
        if (announce) void send('stop', { call: call.id }).catch(() => {});
      }
      if (!disposed) setPhase('idle');
    };
    const release = () => {
      pressing = false;
      attempt++;
      if (!current?.incoming) stop();
    };
    const failed = (call: Conversation) => {
      if (disposed || current !== call) return;
      release();
      stop();
      show('انقطع الاتصال الصوتي. حاول مرة أخرى.');
    };
    const wakeSpeaker = async () => {
      if (primingSpeaker || speakerReady) return;
      primingSpeaker = true;
      const audio = new AudioContext();
      const silence = audio.createMediaStreamDestination().stream;
      player.srcObject = silence;
      try {
        // Prime the same media element during the user gesture for autoplay-restricted browsers.
        await Promise.all([player.play(), audio.resume()]);
        if (disposed) return;
        speakerReady = true;
        setEnabled(true);
      } finally {
        player.pause();
        player.srcObject = null;
        silence.getTracks().forEach((track) => track.stop());
        void audio.close().catch(() => {});
        primingSpeaker = false;
      }
    };
    const setup = (call: Conversation, servers: RTCIceServer[]) => {
      const peer = new RTCPeerConnection({ iceServers: servers });
      call.peer = peer;
      call.timeout = window.setTimeout(() => failed(call), 15_000);
      const acknowledge = () => {
        if (
          current !== call ||
          !call.incoming ||
          call.acknowledged ||
          !call.playing ||
          peer.connectionState !== 'connected' ||
          !call.answering
        )
          return;
        call.acknowledged = true;
        void send('heard', { call: call.id }).catch(() => failed(call));
      };
      peer.onconnectionstatechange = () => {
        if (['disconnected', 'failed', 'closed'].includes(peer.connectionState)) failed(call);
        acknowledge();
      };
      peer.ontrack = ({ track }) => {
        if (!call.incoming || current !== call || !speakerReady || track.kind !== 'audio') return;
        player.srcObject = new MediaStream([track]);
        void player
          .play()
          .then(() => {
            if (current !== call) return;
            call.playing = true;
            acknowledge();
          })
          .catch(() => {
            if (current !== call) return;
            speakerReady = false;
            setEnabled(false);
            failed(call);
            show('تعذّر تشغيل الصوت. فعّل النداء الصوتي من جديد.');
          });
      };
      return { peer, acknowledge };
    };
    const receive = async (incoming: NonNullable<Signal['call']>, servers: RTCIceServer[]) => {
      if (!speakerReady || !incoming.sdp || current || disposed) return;
      const call: Conversation = { id: incoming.id, incoming: true };
      current = call;
      try {
        const { peer, acknowledge } = setup(call, servers);
        await peer.setRemoteDescription({ type: 'offer', sdp: incoming.sdp });
        const sdp = await localSdp(peer, await peer.createAnswer());
        if (!sdp || current !== call) return;
        const response = await send('answer', { call: call.id, sdp });
        if (response.code !== 'ok') throw new Error();
        call.answering = true;
        acknowledge();
      } catch {
        failed(call);
      }
    };
    const update = async (call: Conversation, signal: NonNullable<Signal['call']>) => {
      const peer = call.peer;
      if (!peer || call.answering || !signal.sdp) return;
      call.answering = true;
      try {
        await peer.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
      } catch {
        failed(call);
      }
    };
    const poll = async () => {
      try {
        const result = await send('sync', { ready: speakerReady });
        if (disposed) return;
        online = result.code === 'ok';
        const call = current;
        const signal = result.call;
        if (call && (!signal || signal.id !== call.id)) {
          // The start request may still be in flight while this poll returns.
          if (call.incoming || call.seen) {
            stop(false);
            if (!call.incoming) show('انتهى الاتصال الصوتي.');
          }
        } else if (call && signal) {
          call.seen = true;
          if (call.incoming && signal.live) {
            clearTimeout(call.timeout);
            setPhase('listening');
          }
          if (!call.incoming) {
            void update(call, signal);
            if (
              pressing &&
              signal.heard &&
              call.peer?.connectionState === 'connected' &&
              !call.live
            ) {
              call.live = true;
              clearTimeout(call.timeout);
              const track = call.stream?.getAudioTracks()[0];
              if (track) track.enabled = true;
              setPhase('live');
              void send('live', { call: call.id }).catch(() => failed(call));
            }
          }
        } else if (signal?.incoming) {
          void receive(signal, result.ice || []);
        }
      } catch {
        if (disposed) return;
        if (online || current) show('انقطع الاتصال الصوتي. حاول مرة أخرى.');
        online = false;
        release();
        stop(false);
      } finally {
        if (!disposed) timer = window.setTimeout(poll, 650);
      }
    };
    const press = async () => {
      if (pressing || current || disposed || requestingMicrophone) return;
      pressing = true;
      const ticket = ++attempt;
      const active = () => !disposed && pressing && ticket === attempt;
      show('');
      let stream: MediaStream | undefined;
      try {
        if (
          !navigator.mediaDevices?.getUserMedia ||
          !window.RTCPeerConnection ||
          !window.AudioContext
        ) {
          show('يتطلب النداء متصفحًا يدعم الصوت وصفحة آمنة (HTTPS).');
          return;
        }
        if (!speakerReady) void wakeSpeaker().catch(() => {});
        const first = !microphoneGranted;
        if (!first && !online) {
          show('الاتصال بالخدمة الصوتية غير متاح.');
          return;
        }
        setPhase('connecting');
        requestingMicrophone = true;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } finally {
          requestingMicrophone = false;
        }
        microphoneGranted = true;
        if (first || !active()) return;
        const track = stream.getAudioTracks()[0];
        if (!track) throw new Error();
        track.enabled = false;
        const call: Conversation = { id: crypto.randomUUID(), incoming: false, stream };
        current = call;
        track.onended = () => failed(call);
        const response = await send('start', { call: call.id });
        if (!active()) {
          void send('stop', { call: call.id }).catch(() => {});
          return;
        }
        if (response.code !== 'ok') {
          show(
            response.code === 'busy'
              ? 'النداء الصوتي مشغول.'
              : doctor
                ? 'السكرتير غير متاح'
                : 'الطبيب غير متاح',
          );
          stop(false);
          return;
        }
        const { peer } = setup(call, response.ice || []);
        peer.addTransceiver(track, { direction: 'sendonly', streams: [stream] });
        const sdp = await localSdp(peer, await peer.createOffer());
        if (!active() || current !== call) return;
        if (!sdp) throw new Error();
        const result = await send('offer', { call: call.id, sdp });
        if (result.code !== 'ok') failed(call);
      } catch (error) {
        const denied =
          error instanceof DOMException &&
          ['NotAllowedError', 'SecurityError'].includes(error.name);
        if (active()) stop();
        if (denied) {
          microphoneGranted = false;
          show('رُفض إذن الميكروفون. اسمح باستخدامه من إعدادات المتصفح ثم حاول مجددًا.');
        } else if (active()) {
          show('تعذّر فتح الميكروفون أو تجهيز الاتصال الصوتي.');
        }
      } finally {
        if (stream && current?.stream !== stream)
          stream.getTracks().forEach((track) => track.stop());
        if (active() && !current) {
          pressing = false;
          setPhase('idle');
        }
      }
    };
    const onHidden = () => {
      if (document.hidden) release();
    };
    const offline = () => {
      release();
      stop(false);
      show('انقطع الاتصال الصوتي. حاول مرة أخرى.');
    };

    controls.current = {
      press: () => void press(),
      release,
      enable: () =>
        void wakeSpeaker()
          .then(() => show(''))
          .catch(() => show('تعذّر تفعيل مكبّر الصوت.')),
    };
    window.addEventListener('blur', release);
    window.addEventListener('offline', offline);
    window.addEventListener('pagehide', offline);
    document.addEventListener('visibilitychange', onHidden);
    void poll();
    return () => {
      disposed = true;
      controls.current = null;
      release();
      stop();
      void send('leave').catch(() => {});
      player.pause();
      player.srcObject = null;
      clearTimeout(timer);
      window.removeEventListener('blur', release);
      window.removeEventListener('offline', offline);
      window.removeEventListener('pagehide', offline);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [api, doctor]);

  return (
    <div className="clinic-intercom">
      <audio ref={speaker} playsInline hidden />
      <div className="intercom-controls">
        <button
          type="button"
          className={
            phase === 'live'
              ? 'button secondary intercom-talk transmitting'
              : 'button secondary intercom-talk'
          }
          aria-disabled={phase === 'listening'}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            controls.current?.press();
          }}
          onPointerUp={() => controls.current?.release()}
          onPointerCancel={() => controls.current?.release()}
          onLostPointerCapture={() => controls.current?.release()}
          onBlur={() => controls.current?.release()}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.code !== 'Space') return;
            event.preventDefault();
            if (!event.repeat) controls.current?.press();
          }}
          onKeyUp={(event) => {
            if (event.code !== 'Space') return;
            event.preventDefault();
            controls.current?.release();
          }}
        >
          {phase === 'live' ? (
            <AudioLines size={18} className="intercom-wave" />
          ) : (
            <Mic size={17} />
          )}
          {phase === 'live'
            ? 'جارٍ الإرسال'
            : phase === 'connecting'
              ? 'جارٍ تجهيز الاتصال…'
              : 'اضغط للتحدث'}
        </button>
        {!doctor && !enabled && (
          <button
            type="button"
            className="button secondary intercom-enable"
            onClick={() => controls.current?.enable()}
          >
            <Volume2 size={17} /> تفعيل النداء الصوتي
          </button>
        )}
      </div>
      <span role="status" className="intercom-status">
        {phase === 'listening' ? (doctor ? 'السكرتير يتحدث' : 'الطبيب يتحدث') : message}
      </span>
    </div>
  );
}
