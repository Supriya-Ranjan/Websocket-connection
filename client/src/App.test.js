import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { io } from "socket.io-client";
import App from "./App";

jest.mock("socket.io-client", () => ({ io: jest.fn() }));

let socket;
let handlers;
let track;
let stream;

const fakeMic = (deviceId) => ({
  kind: "audio",
  enabled: true,
  stop: jest.fn(),
  getSettings: () => ({ deviceId }),
});

const fakeStream = (...tracks) => ({
  getTracks: () => tracks,
  getAudioTracks: () => tracks,
  getVideoTracks: () => [],
  addTrack: (item) => tracks.push(item),
  removeTrack: (item) => tracks.splice(tracks.indexOf(item), 1),
});

beforeEach(() => {
  handlers = {};
  socket = {
    connected: true,
    on: jest.fn((event, handler) => {
      handlers[event] = handler;
    }),
    off: jest.fn((event) => {
      delete handlers[event];
    }),
    emit: jest.fn(),
  };
  io.mockReturnValue(socket);

  // jsdom has no camera or microphone support
  localStorage.clear();
  track = fakeMic("mic-1");
  stream = fakeStream(track);
  navigator.mediaDevices = {
    getUserMedia: jest.fn().mockResolvedValue(stream),
    enumerateDevices: jest.fn().mockResolvedValue([
      { kind: "audioinput", deviceId: "mic-1", label: "Built-in mic" },
      { kind: "audioinput", deviceId: "mic-2", label: "Headset" },
    ]),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  };
});

afterEach(() => {
  delete navigator.mediaDevices;
});

const renderApp = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

const mediaReady = () =>
  waitFor(() => expect(screen.getByRole("button", { name: "Mute" })).toBeEnabled());

const enterRoom = async () => {
  userEvent.type(screen.getByPlaceholderText(/enter your email/i), "a@example.com");
  userEvent.type(screen.getByPlaceholderText(/enter room code/i), "42");
  // Also lets the devices finish opening
  await act(async () => {
    userEvent.click(screen.getByRole("button", { name: /enter room/i }));
  });
};

test("joins the room with the entered email and room code", async () => {
  renderApp();
  await enterRoom();

  await mediaReady();
  expect(socket.emit).toHaveBeenCalledWith("join-room", {
    roomId: "42",
    emailId: "a@example.com",
  });

  act(() => handlers["joined-room"]({ roomId: "42" }));
  expect(screen.getByRole("status")).toHaveTextContent(/waiting for someone/i);
});

test("does not join when camera and microphone access is refused", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  navigator.mediaDevices.getUserMedia.mockRejectedValue(
    Object.assign(new Error("denied"), { name: "NotAllowedError" })
  );
  renderApp();
  await enterRoom();

  expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(socket.emit).not.toHaveBeenCalled();
});

test("mutes the microphone, and releases it on leaving", async () => {
  renderApp();
  await enterRoom();

  await mediaReady();
  userEvent.click(screen.getByRole("button", { name: "Mute" }));
  expect(track.enabled).toBe(false);

  userEvent.click(screen.getByRole("button", { name: "Leave" }));
  expect(track.stop).toHaveBeenCalled();
  expect(socket.emit).toHaveBeenCalledWith("leave-room");
  expect(screen.getByPlaceholderText(/enter your email/i)).toBeInTheDocument();
});

test("asks for an email when a room link is opened directly", () => {
  renderApp("/room/42");

  expect(screen.getByPlaceholderText(/enter your email/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/enter room code/i)).toHaveValue("42");
});

test("rejects an invalid email", () => {
  renderApp();
  userEvent.type(screen.getByLabelText("Email"), "123");
  userEvent.type(screen.getByLabelText("Room code"), "42");
  userEvent.click(screen.getByRole("button", { name: /enter room/i }));

  expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
});

const openSettings = async () => {
  await mediaReady();
  userEvent.click(screen.getByRole("button", { name: "Device settings" }));
  await screen.findByRole("option", { name: "Headset" });
  return screen.getByLabelText("Microphone");
};

test("switches microphone, stays muted, and remembers the choice", async () => {
  renderApp();
  await enterRoom();
  const select = await openSettings();
  expect(select).toHaveValue("mic-1");
  userEvent.click(screen.getByRole("button", { name: "Mute" }));

  const headset = fakeMic("mic-2");
  navigator.mediaDevices.getUserMedia.mockResolvedValue(fakeStream(headset));
  userEvent.selectOptions(select, "mic-2");

  await waitFor(() => expect(select).toHaveValue("mic-2"));
  expect(stream.getTracks()).toEqual([headset]);
  expect(headset.enabled).toBe(false);
  expect(track.stop).toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem("preferred-devices"))).toEqual({
    audioinput: "mic-2",
  });
});

test("keeps the current microphone when the new one fails", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  renderApp();
  await enterRoom();
  const select = await openSettings();

  navigator.mediaDevices.getUserMedia.mockRejectedValue(new Error("gone"));
  userEvent.selectOptions(select, "mic-2");

  expect(await screen.findByText(/couldn't switch microphone/i)).toBeInTheDocument();
  expect(select).toHaveValue("mic-1");
  expect(track.stop).not.toHaveBeenCalled();
});

test("opens the saved microphone, and another one if that fails", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  localStorage.setItem("preferred-devices", '{"audioinput":"mic-2"}');
  const { getUserMedia } = navigator.mediaDevices;
  getUserMedia.mockRejectedValueOnce(new Error("in use"));
  renderApp();
  await enterRoom();

  await mediaReady();
  expect(getUserMedia).toHaveBeenNthCalledWith(1, {
    video: true,
    audio: { deviceId: { exact: "mic-2" } },
  });
  expect(getUserMedia).toHaveBeenNthCalledWith(2, { video: true, audio: true });
});
