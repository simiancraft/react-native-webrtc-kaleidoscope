// In-process loopback call, native variant. Sends the displayed track from one
// RTCPeerConnection to another inside the app, so effect frames pass through a
// real video encoder (and decoder) the way they do in a call; the local preview
// alone never encodes a frame. The callee's received track is what a remote peer
// would see. Metro resolves the .web.ts sibling for the web target.
//
// No signalling server and no ICE servers: both ends live in this process, so
// the offer, answer, and candidates are handed across directly and the
// connection uses host candidates on the loopback interface.

import { useEffect, useState } from 'react';
import {
  MediaStream,
  type MediaStreamTrack as RNWebRTCMediaStreamTrack,
  RTCPeerConnection,
} from 'react-native-webrtc';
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
      const received = event.track;
      if (closed || !received || received.kind !== 'video') return;
      setCall({ status: 'connected', received: received as unknown as MediaStreamTrack });
    });

    // On native the track is a react-native-webrtc instance carried across the
    // demo's DOM-typed boundary; cast it back for MediaStream and addTrack.
    const sent = track as unknown as RNWebRTCMediaStreamTrack;
    caller.addTrack(sent, new MediaStream([sent]));

    const negotiate = async () => {
      const offer = await caller.createOffer({});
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
