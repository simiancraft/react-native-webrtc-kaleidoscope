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
  type RTCIceCandidate,
  RTCPeerConnection,
} from 'react-native-webrtc';
import type { LoopbackCall } from './use-loopback-call.types';

// react-native-webrtc's RTCPeerConnection extends an event-target shim whose
// types it does not ship, so addEventListener is invisible to the compiler.
// This is the subset the hook listens to.
type PeerEvents = {
  addEventListener(
    type: 'icecandidate',
    listener: (event: { candidate: RTCIceCandidate | null }) => void,
  ): void;
  addEventListener(
    type: 'track',
    listener: (event: { track: RNWebRTCMediaStreamTrack }) => void,
  ): void;
};
const events = (pc: RTCPeerConnection): PeerEvents => pc as unknown as PeerEvents;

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

    events(caller).addEventListener('icecandidate', (event) => {
      if (event.candidate) void callee.addIceCandidate(event.candidate);
    });
    events(callee).addEventListener('icecandidate', (event) => {
      if (event.candidate) void caller.addIceCandidate(event.candidate);
    });
    events(callee).addEventListener('track', (event) => {
      if (closed || event.track.kind !== 'video') return;
      setCall({ status: 'connected', received: event.track as unknown as MediaStreamTrack });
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
