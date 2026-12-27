import { useCallback, useEffect, useRef, useState } from "react";
import { useDevices } from "../hooks/useDevices";
import { getPreferences } from "../utils/devicePreferences";
import { useSocket } from "./Socket";

const ICE_SERVERS = [
  {
    urls: [
      "stun:stun.l.google.com:19302",
      "stun:global.stun.twilio.com:3478",
    ],
  },
];

const ALL_ON = { micOn: true, cameraOn: true };

// Browsers may ignore "ideal", so ask for the exact saved device when we can see
// it is there. Before permission is given, ids are hidden and a hint is all we
// can send.
const getPreferredDevices = async () => {
  const saved = getPreferences();
  const available = await navigator.mediaDevices.enumerateDevices();
  const prefer = (kind) => {
    const deviceId = saved[kind];
    if (!deviceId) return true;
    const isAvailable = available.some(
      (device) => device.kind === kind && device.deviceId === deviceId
    );
    return { deviceId: isAvailable ? { exact: deviceId } : { ideal: deviceId } };
  };
  return { video: prefer("videoinput"), audio: prefer("audioinput") };
};

const getLocalMedia = async () => {
  const { video, audio } = await getPreferredDevices();
  // Saved devices first, then any, then audio only if no camera works
  const attempts = [{ video, audio }, { video: true, audio: true }, { audio }];

  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (error) {
      if (error.name === "NotAllowedError") throw error;
      console.warn("Could not open devices, trying others", error);
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: true });
};

/**
 * Runs a one-to-one call in a room. The person already in the room calls
 * whoever joins after them.
 *
 * status: starting | waiting | connecting | connected | failed | full | media-error
 */
export const usePeer = (roomId, emailId) => {
  const { socket } = useSocket();
  const [status, setStatus] = useState("starting");
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [remoteEmail, setRemoteEmail] = useState("");
  const [remoteMedia, setRemoteMedia] = useState(ALL_ON);
  const [micOn, setMicOn] = useState(true);
  const [cameraWanted, setCameraWanted] = useState(true);
  const [attempt, setAttempt] = useState(0);

  const hasCamera = Boolean(localStream?.getVideoTracks().length);
  const cameraOn = hasCamera && cameraWanted;
  const mediaState = useRef(ALL_ON);
  const peerRef = useRef(null);
  const devices = useDevices(localStream, peerRef);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const toggleMic = useCallback(() => setMicOn((on) => !on), []);
  const toggleCamera = useCallback(() => setCameraWanted((on) => !on), []);

  // Apply mic/camera changes to our own tracks and tell the other person
  useEffect(() => {
    mediaState.current = { micOn, cameraOn };
    if (!localStream) return;
    localStream.getAudioTracks().forEach((track) => {
      track.enabled = micOn;
    });
    localStream.getVideoTracks().forEach((track) => {
      track.enabled = cameraOn;
    });
    if (socket.connected) socket.emit("media-state", mediaState.current);
  }, [socket, localStream, micOn, cameraOn]);

  useEffect(() => {
    if (!roomId || !emailId) return undefined;

    let cancelled = false;
    let stream = null;
    let peer = null;

    const closePeer = () => {
      if (peer) {
        peer.ontrack = null;
        peer.onicecandidate = null;
        peer.onconnectionstatechange = null;
        peer.close();
      }
      peer = null;
      peerRef.current = null;
      setRemoteStream(null);
    };

    // A closed connection can't be reused, so every call gets a new one
    const openPeer = () => {
      closePeer();
      const connection = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      stream.getTracks().forEach((track) => connection.addTrack(track, stream));
      connection.ontrack = (event) => setRemoteStream(event.streams[0]);
      connection.onicecandidate = ({ candidate }) => {
        if (candidate) socket.emit("ice-candidate", { candidate });
      };
      connection.onconnectionstatechange = () => {
        if (connection.connectionState === "connected") setStatus("connected");
        if (connection.connectionState === "failed") setStatus("failed");
      };
      peer = connection;
      peerRef.current = connection;
      setStatus("connecting");
      return connection;
    };

    // Ignores errors from a connection that was closed or replaced meanwhile
    const negotiate = async (connection, steps) => {
      try {
        await steps();
      } catch (error) {
        if (connection !== peer) return;
        console.error("Call setup failed", error);
        setStatus("failed");
      }
    };

    // In the two handlers below, the description is sent before it is set
    // locally. ICE candidates only start after it is set, so the other side
    // always receives the description first.
    const handleUserJoined = (data) => {
      setRemoteEmail(data.emailId);
      setRemoteMedia(ALL_ON);
      socket.emit("media-state", mediaState.current);
      const connection = openPeer();
      negotiate(connection, async () => {
        const offer = await connection.createOffer();
        if (connection !== peer) return;
        socket.emit("call-user", { offer });
        await connection.setLocalDescription(offer);
      });
    };

    const handleIncomingCall = ({ from, offer }) => {
      setRemoteEmail(from);
      socket.emit("media-state", mediaState.current);
      const connection = openPeer();
      negotiate(connection, async () => {
        await connection.setRemoteDescription(offer);
        const ans = await connection.createAnswer();
        if (connection !== peer) return;
        socket.emit("call-accepted", { ans });
        await connection.setLocalDescription(ans);
      });
    };

    const handleCallAccepted = ({ ans }) => {
      const connection = peer;
      if (!connection) return;
      negotiate(connection, () => connection.setRemoteDescription(ans));
    };

    const handleIceCandidate = async ({ candidate }) => {
      try {
        await peer?.addIceCandidate(candidate);
      } catch (error) {
        // One bad candidate doesn't end the call; others may still work
        console.warn("Ignored ICE candidate", error);
      }
    };

    const handleUserLeft = () => {
      closePeer();
      setRemoteEmail("");
      setStatus("waiting");
    };

    const handleRoomFull = () => {
      closePeer();
      setStatus("full");
    };

    const handleJoined = () => {
      setRemoteMedia(ALL_ON);
      setStatus("waiting");
    };

    // Also runs after a reconnect, when the server has forgotten this socket
    const join = () => socket.emit("join-room", { roomId, emailId });

    const listeners = {
      "joined-room": handleJoined,
      "room-full": handleRoomFull,
      "user-joined": handleUserJoined,
      "incoming-call": handleIncomingCall,
      "call-accepted": handleCallAccepted,
      "ice-candidate": handleIceCandidate,
      "media-state": setRemoteMedia,
      "user-left": handleUserLeft,
      connect: join,
    };

    const start = async () => {
      setStatus("starting");
      try {
        const media = await getLocalMedia();
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        setLocalStream(media);
      } catch (error) {
        console.error("Could not open camera or microphone", error);
        if (!cancelled) setStatus("media-error");
        return;
      }
      Object.entries(listeners).forEach(([event, handler]) =>
        socket.on(event, handler)
      );
      if (socket.connected) join();
    };

    start();

    return () => {
      cancelled = true;
      Object.entries(listeners).forEach(([event, handler]) =>
        socket.off(event, handler)
      );
      if (stream) {
        if (socket.connected) socket.emit("leave-room");
        stream.getTracks().forEach((track) => track.stop());
      }
      closePeer();
      setLocalStream(null);
      setRemoteEmail("");
    };
  }, [socket, roomId, emailId, attempt]);

  return {
    status,
    localStream,
    remoteStream,
    remoteEmail,
    remoteMedia,
    micOn,
    cameraOn,
    hasCamera,
    devices,
    toggleMic,
    toggleCamera,
    retry,
  };
};
