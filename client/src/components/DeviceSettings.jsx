import React from "react";

const DeviceSelect = ({ id, label, options, value, onChange, disabled, children }) => {
  const isListed = options.some((device) => device.deviceId === value);

  return (
    <div className="device-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        {children}
        {/* The device in use was unplugged, or there isn't one */}
        {!children && !isListed && (
          <option value={value} disabled>
            {options.length ? `Choose a ${label.toLowerCase()}` : "None found"}
          </option>
        )}
        {options.map((device, index) => (
          <option key={device.deviceId} value={device.deviceId}>
            {device.label || `${label} ${index + 1}`}
          </option>
        ))}
      </select>
    </div>
  );
};

const DeviceSettings = ({ id, devices, hasCamera }) => (
  <section id={id} className="device-settings" aria-label="Device settings">
    <DeviceSelect
      id="camera-select"
      label="Camera"
      options={devices.cameras}
      value={devices.cameraId}
      onChange={devices.selectCamera}
      disabled={!hasCamera || devices.switching}
    />
    <DeviceSelect
      id="microphone-select"
      label="Microphone"
      options={devices.microphones}
      value={devices.microphoneId}
      onChange={devices.selectMicrophone}
      disabled={devices.switching}
    />
    {devices.speakers.length > 0 && (
      <DeviceSelect
        id="speaker-select"
        label="Speaker"
        options={devices.speakers}
        value={devices.speakerId}
        onChange={devices.selectSpeaker}
      >
        <option value="">System default</option>
      </DeviceSelect>
    )}
    <p className="device-error" aria-live="polite">
      {devices.deviceError}
    </p>
  </section>
);

export default DeviceSettings;
