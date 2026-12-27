// Remembers the chosen devices in this browser, keyed by device kind
// ("videoinput", "audioinput", "audiooutput")
const KEY = "preferred-devices";

export const getPreferences = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};

export const savePreference = (kind, deviceId) => {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...getPreferences(), [kind]: deviceId })
    );
  } catch {
    // Storage can be blocked; the choice then only lasts for this call
  }
};
