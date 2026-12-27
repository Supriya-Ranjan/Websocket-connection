import React, { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import DeviceSettings from "../components/DeviceSettings";
import Icon from "../components/Icon";
import { usePeer } from "../providers/Peer";
import { isValidEmail } from "../utils/email";

const STATUS_TEXT = {
  starting: "Allow camera and microphone access to join…",
  waiting: "Waiting for someone else to join…",
  connecting: "Connecting…",
  connected: "Connected",
  failed: "Couldn't connect to the other person.",
  full: "This room already has two people in it.",
  "media-error":
    "Couldn't open your camera or microphone. Check your browser's permissions, then try again.",
};

const CAN_RETRY = ["failed", "full", "media-error"];

const VideoTile = ({
  stream,
  name,
  email,
  micOn,
  cameraOn,
  speakerId = "",
  isLocal = false,
}) => {
  const ref = useRef(null);
  const showVideo = Boolean(stream) && cameraOn;

  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);

  useEffect(() => {
    const video = ref.current;
    // sinkId is missing in browsers that can't choose a speaker
    if (isLocal || !video || !("sinkId" in video) || video.sinkId === speakerId)
      return;
    video
      .setSinkId(speakerId)
      .catch((error) => console.warn("Could not change speaker", error));
  }, [isLocal, speakerId]);

  return (
    <section className="video-tile" aria-label={name}>
      {/* Stays mounted while the camera is off, because it also plays the audio */}
      <video
        ref={ref}
        className={isLocal ? "mirrored" : undefined}
        autoPlay
        playsInline
        muted={isLocal}
      />
      {!showVideo && (
        <div className="video-placeholder">
          <span className="avatar" aria-hidden="true">
            {email[0].toUpperCase()}
          </span>
        </div>
      )}
      <div className="tile-footer">
        <span className="tile-name">{name}</span>
        {stream && !micOn && (
          <span className="media-badge">
            <Icon name="mic" off /> Muted
          </span>
        )}
        {stream && !cameraOn && (
          <span className="media-badge">
            <Icon name="camera" off /> Camera off
          </span>
        )}
      </div>
    </section>
  );
};

const ControlButton = ({ icon, off, label, ...props }) => (
  <button
    className={`control-button${off ? " is-off" : ""}`}
    aria-label={label}
    title={label}
    {...props}
  >
    <Icon name={icon} off={off} />
  </button>
);

const RoomPage = () => {
  const { roomId } = useParams();
  const savedEmail = useLocation().state?.emailId;
  const emailId = isValidEmail(savedEmail) ? savedEmail : null;
  const navigate = useNavigate();
  const call = usePeer(roomId, emailId);
  const [showSettings, setShowSettings] = useState(false);

  // Opened from a link, so we don't know who this is yet
  if (!emailId) return <Navigate to="/" replace state={{ roomId }} />;

  return (
    <main className="room-page-container">
      <header className="room-header">
        <h1>Room {roomId}</h1>
        <div className="room-status">
          <p role="status" className={`status-${call.status}`}>
            {STATUS_TEXT[call.status]}
          </p>
          {CAN_RETRY.includes(call.status) && (
            <button className="retry-button" onClick={call.retry}>
              Try again
            </button>
          )}
        </div>
      </header>

      <div className="video-grid">
        <VideoTile
          stream={call.localStream}
          name={`You (${emailId})`}
          email={emailId}
          micOn={call.micOn}
          cameraOn={call.cameraOn}
          isLocal
        />
        {call.remoteEmail ? (
          <VideoTile
            stream={call.remoteStream}
            name={call.remoteEmail}
            email={call.remoteEmail}
            micOn={call.remoteMedia.micOn}
            cameraOn={call.remoteMedia.cameraOn}
            speakerId={call.devices.speakerId}
          />
        ) : (
          <section className="video-tile empty-tile">
            <p>No one else is here yet.</p>
            <p>
              Ask them to enter room code <strong>{roomId}</strong>
            </p>
          </section>
        )}
      </div>

      {showSettings && call.localStream && (
        <DeviceSettings
          id="device-settings"
          devices={call.devices}
          hasCamera={call.hasCamera}
        />
      )}

      <div className="call-controls">
        <ControlButton
          icon="mic"
          off={!call.micOn}
          label={call.micOn ? "Mute" : "Unmute"}
          onClick={call.toggleMic}
          disabled={!call.localStream}
        />
        <ControlButton
          icon="camera"
          off={!call.cameraOn}
          label={call.cameraOn ? "Turn camera off" : "Turn camera on"}
          onClick={call.toggleCamera}
          disabled={!call.hasCamera}
        />
        <ControlButton
          icon="settings"
          label="Device settings"
          onClick={() => setShowSettings((shown) => !shown)}
          disabled={!call.localStream}
          aria-expanded={showSettings}
          aria-controls="device-settings"
        />
        <button className="leave-button" onClick={() => navigate("/")}>
          <Icon name="leave" /> Leave
        </button>
      </div>
    </main>
  );
};

export default RoomPage;
