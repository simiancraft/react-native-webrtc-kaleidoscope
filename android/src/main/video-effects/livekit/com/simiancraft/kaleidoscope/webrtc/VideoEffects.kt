// The frame-processor API of the consumer's react-native-webrtc, resolved against
// whichever package it publishes that API in. android/build.gradle compiles
// exactly one of video-effects/oney and video-effects/livekit.
//
// @livekit/react-native-webrtc 150.2.0 and later publish it as
// io.livekit.reactnative.webrtc.videoEffects.
package com.simiancraft.kaleidoscope.webrtc

import io.livekit.reactnative.webrtc.videoEffects.ProcessorProvider

typealias VideoFrameProcessor = io.livekit.reactnative.webrtc.videoEffects.VideoFrameProcessor
typealias VideoFrameProcessorFactoryInterface = io.livekit.reactnative.webrtc.videoEffects.VideoFrameProcessorFactoryInterface

/** Register [factory] as the effect [name] with the linked fork's ProcessorProvider. */
fun addProcessor(
    name: String,
    factory: VideoFrameProcessorFactoryInterface,
) = ProcessorProvider.addProcessor(name, factory)
