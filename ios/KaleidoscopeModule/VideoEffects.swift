// The frame-processor API of the consumer's react-native-webrtc, under the names
// the effect code uses. Mirrors android/src/main/video-effects/.
//
// Upstream react-native-webrtc, and @livekit/react-native-webrtc before 150.2.0,
// name it ProcessorProvider and VideoFrameProcessorDelegate. LiveKit 150.2.0 and
// later prefix both with LKRN; Kaleidoscope.podspec sets
// KALEIDOSCOPE_LKRN_VIDEO_EFFECTS when the linked fork ships the prefixed
// headers, and these aliases restore the unprefixed names.
#if KALEIDOSCOPE_LKRN_VIDEO_EFFECTS
    import livekit_react_native_webrtc

    public typealias ProcessorProvider = LKRNProcessorProvider
    public typealias VideoFrameProcessorDelegate = LKRNVideoFrameProcessorDelegate
#endif
