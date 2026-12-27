import { useCallback, useEffect, useRef, useState } from "react";
import { getPreferences, savePreference } from "../utils/devicePreferences";

// Not every browser lets a page choose the speaker
const canChooseSpeaker = "setSinkId" in HTMLMediaElement.prototype;

const INPUTS = {
  videoinput: { constraint: "video", trackKind: "video", name: "camera" },
  audioinput: { constraint: "audio", trackKind: "audio", name: "microphone" },
};

const openDevice = async (kind, deviceId) => {
  const media = await navigator.mediaDevices.getUserMedia({
    [INPUTS[kind].constraint]: { deviceId: { exact: deviceId } },
  });
  return media.getTracks()[0];
};

const findTrack = (stream, kind) =>
  stream?.getTracks().find((track) => track.kind === INPUTS[kind].trackKind);

/**
 * Lists cameras, microphones and speakers, and switches between them during a
 * call. New tracks replace the old ones inside localStream and the current
 * connection, so the call doesn't need to be set up again.
 */
export const useDevices = (localStream, peerRef) => {
  const [devices, setDevices] = useState([]);
  const [selected, setSelected] = useState({});
  const [speakerId, setSpeakerId] = useState(
    () => getPreferences().audiooutput || ""
  );
  const [switching, setSwitching] = useState(false);
  const [deviceError, setDeviceError] = useState("");
  const currentStream = useRef(null);

  const readSelected = useCallback((stream) => {
    setSelected({
      videoinput: findTrack(stream, "videoinput")?.getSettings().deviceId || "",
      audioinput: findTrack(stream, "audioinput")?.getSettings().deviceId || "",
    });
  }, []);

  useEffect(() => {
    if (!localStream) return undefined;
    let active = true;
    currentStream.current = localStream;
    readSelected(localStream);
    setDeviceError("");

    // Names are only available after permission is given, so list them now
    const refresh = async () => {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        if (active) setDevices(list.filter((device) => device.deviceId));
      } catch (error) {
        console.warn("Could not list devices", error);
      }
    };

    refresh();
    navigator.mediaDevices.addEventListener("devicechange", refresh);
    return () => {
      active = false;
      currentStream.current = null;
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, [localStream, readSelected]);

  const selectInput = useCallback(
    async (kind, deviceId) => {
      const stream = localStream;
      const oldTrack = findTrack(stream, kind);
      if (!oldTrack) return;

      const { name } = INPUTS[kind];
      setSwitching(true);
      setDeviceError("");
      try {
        let track;
        let switched = true;
        try {
          track = await openDevice(kind, deviceId);
        } catch (error) {
          if (error.name !== "NotReadableError") throw error;
          // Many phones can't open two cameras at once: release the old one
          // first, and go back to it if the new one still won't open
          const oldId = oldTrack.getSettings().deviceId;
          oldTrack.stop();
          try {
            track = await openDevice(kind, deviceId);
          } catch {
            track = await openDevice(kind, oldId);
            switched = false;
          }
        }

        // The call ended or restarted while the device was opening
        if (currentStream.current !== stream) {
          track.stop();
          return;
        }

        track.enabled = oldTrack.enabled;
        stream.removeTrack(oldTrack);
        stream.addTrack(track);
        const sender = peerRef.current
          ?.getSenders()
          .find((item) => item.track === oldTrack);
        oldTrack.stop();
        await sender?.replaceTrack(track);

        if (switched) savePreference(kind, deviceId);
        else setDeviceError(`Couldn't open that ${name}. It may be in use.`);
      } catch (error) {
        console.error(`Could not switch ${name}`, error);
        setDeviceError(`Couldn't switch ${name}. Try another one.`);
      } finally {
        if (currentStream.current === stream) readSelected(stream);
        setSwitching(false);
      }
    },
    [localStream, peerRef, readSelected]
  );

  const selectSpeaker = useCallback((deviceId) => {
    setSpeakerId(deviceId);
    savePreference("audiooutput", deviceId);
  }, []);

  const ofKind = (kind) => devices.filter((device) => device.kind === kind);
  // Browsers list the system default as its own entry; "" already covers it
  const speakers = canChooseSpeaker
    ? ofKind("audiooutput").filter((device) => device.deviceId !== "default")
    : [];

  return {
    cameras: ofKind("videoinput"),
    microphones: ofKind("audioinput"),
    speakers,
    cameraId: selected.videoinput || "",
    microphoneId: selected.audioinput || "",
    // Use the system default while the saved speaker is unplugged
    speakerId: speakers.some((device) => device.deviceId === speakerId)
      ? speakerId
      : "",
    switching,
    deviceError,
    selectCamera: (deviceId) => selectInput("videoinput", deviceId),
    selectMicrophone: (deviceId) => selectInput("audioinput", deviceId),
    selectSpeaker,
  };
};
