// Group discussion in the halls, through a LiveKit server (an SFU): each person sends one stream however many listen.
// Loaded only when someone joins, so the park itself stays small.
import { Room, RoomEvent, Track } from "livekit-client";

window.BuildParkStage = async function join({ url, token, silenced, changed, left }) {
  const room = new Room({ adaptiveStream: false, audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true } });
  const tags = new Map();
  const quiet = (p) => p.setVolume?.(silenced(p.identity) ? 0 : 1);
  room
    .on(RoomEvent.TrackSubscribed, (track, _pub, who) => {
      if (track.kind !== Track.Kind.Audio) return;
      tags.set(track.sid, track.attach());
      document.body.append(tags.get(track.sid));
      quiet(who);
      changed();
    })
    .on(RoomEvent.TrackUnsubscribed, (track) => {
      track.detach().forEach((e) => e.remove());
      tags.delete(track.sid);
      changed();
    })
    .on(RoomEvent.ActiveSpeakersChanged, changed)
    .on(RoomEvent.ParticipantConnected, changed)
    .on(RoomEvent.ParticipantDisconnected, changed)
    .on(RoomEvent.Disconnected, () => {
      tags.forEach((e) => e.remove());
      left();
    });
  await room.connect(url, token);
  await room.startAudio().catch(() => {});
  return {
    speak: (on) => room.localParticipant.setMicrophoneEnabled(on),
    speaking: () => new Set(room.activeSpeakers.map((p) => p.identity)),
    count: () => room.remoteParticipants.size + 1,
    refresh: () => room.remoteParticipants.forEach(quiet),
    leave: () => room.disconnect(),
  };
};
