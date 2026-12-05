# Consumer R8 / ProGuard rules for react-native-webrtc-kaleidoscope.
# AGP applies these to any app that minifies its release build, which the Expo
# SDK 58 template does by default (android.enableMinifyInReleaseBuilds=true).
#
# This module's own Kotlin needs no rules: it has no JNI and no reflection, and
# the app references its entry points directly. The rules are for MediaPipe
# Tasks, which the module brings into the app. com.google.mediapipe:tasks-vision
# 0.10.14 shipped the framework rules below in its AAR (proguard.txt); 0.10.32
# ships none, and neither does tasks-core, so without them R8 renames or strips
# what libmediapipe_tasks_vision_jni.so looks up by name. Drop a rule here only
# after confirming the pinned MediaPipe AAR carries it again.

# Public members of the framework's public interfaces. Native code calls
# PacketCallback#process and PacketListCallback#process on implementations.
-keep public interface com.google.mediapipe.framework.* {
  public *;
}

# Invoked by native code.
-keep public class com.google.mediapipe.framework.Packet {
  public static *** create(***);
  public long getNativeHandle();
  public void release();
}

# Invoked by native code.
-keep public class com.google.mediapipe.framework.PacketCreator {
  *** releaseWithSyncToken(...);
}

# Constructed by native code to raise a graph error into Java.
-keep public class com.google.mediapipe.framework.MediaPipeException {
  <init>(int, byte[]);
}

# Fields read by native code (PacketCreator#createProto).
-keep class com.google.mediapipe.framework.ProtoUtil$SerializedMessage { *; }

# protobuf-javalite reads generated message fields by name through reflection,
# and ships no rules of its own. MediaPipe's graph, options, and result protos
# are all lite messages.
-keepclassmembers class * extends com.google.protobuf.GeneratedMessageLite {
  <fields>;
}
