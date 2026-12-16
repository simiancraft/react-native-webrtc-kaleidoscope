// In-process loopback call, web variant: the browser's own RTCPeerConnection,
// otherwise the same shape as the native hook (see use-loopback-call.ts).

import { useEffect, useState } from 'react';
import type { LoopbackCall } from './use-loopback-call.types';

export const useLoopbackCall = (track: MediaStreamTrack | null, enabled: boolean): LoopbackCall => {
  const [call, setCall] = useState<LoopbackCall>({ status: 'off' });

  useEffect(() => {
    if (!enabled || !track) {
      setCall({ status: 'off' });
      return;
    }
    let closed = false;
    const caller = new RTCPeerConnection({ iceServers: [] });
    const callee = new RTCPeerConnection({ iceServers: [] });
    setCall({ status: 'connecting' });

    caller.addEventListener('icecandidate', (event) => {
      if (event.candidate) void callee.addIceCandidate(event.candidate);
    });
    callee.addEventListener('icecandidate', (event) => {
      if (event.candidate) void caller.addIceCandidate(event.candidate);
    });
    callee.addEventListener('track', (event) => {
      if (closed || event.track.kind !== 'video') return;
      setCall({ status: 'connected', received: event.track });
    });

    caller.addTrack(track, new MediaStream([track]));

    const negotiate = async () => {
      const offer = await caller.createOffer();
      await caller.setLocalDescription(offer);
      await callee.setRemoteDescription(offer);
      const answer = await callee.createAnswer();
      await callee.setLocalDescription(answer);
      await caller.setRemoteDescription(answer);
    };
    negotiate().catch((err: unknown) => {
      if (closed) return;
      setCall({ status: 'error', error: err instanceof Error ? err : new Error(String(err)) });
    });

    return () => {
      closed = true;
      caller.close();
      callee.close();
    };
  }, [track, enabled]);

  return call;
};
