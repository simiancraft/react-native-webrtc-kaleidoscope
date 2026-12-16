// The frame-processor API of the consumer's react-native-webrtc, resolved against
// whichever package it publishes that API in. android/build.gradle compiles
// exactly one of video-effects/oney and video-effects/livekit.
//
// Upstream react-native-webrtc, and @livekit/react-native-webrtc before 150.2.0,
// publish it as com.oney.WebRTCModule.videoEffects.
package com.simiancraft.kaleidoscope.webrtc

import com.oney.WebRTCModule.videoEffects.ProcessorProvider

typealias VideoFrameProcessor = com.oney.WebRTCModule.videoEffects.VideoFrameProcessor
typealias VideoFrameProcessorFactoryInterface = com.oney.WebRTCModule.videoEffects.VideoFrameProcessorFactoryInterface

/** Register [factory] as the effect [name] with the linked fork's ProcessorProvider. */
fun addProcessor(
    name: String,
    factory: VideoFrameProcessorFactoryInterface,
) = ProcessorProvider.addProcessor(name, factory)
