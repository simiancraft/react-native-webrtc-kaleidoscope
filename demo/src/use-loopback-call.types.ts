// State of the demo's in-process loopback call (see use-loopback-call.ts).
// `received` is the track the callee decoded: what a remote peer would see.
export type LoopbackCall =
  | { status: 'off' }
  | { status: 'connecting' }
  | { status: 'connected'; received: MediaStreamTrack }
  | { status: 'error'; error: Error };
